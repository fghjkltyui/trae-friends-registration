(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.NLAudioPlayer = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  class NLAudioPlayer {
    constructor(options) {
      const opts = options || {};
      const scope = typeof window !== 'undefined' ? window : globalThis;
      this.AudioContextClass = opts.AudioContextClass || scope.AudioContext || scope.webkitAudioContext;
      this.fetchImpl = opts.fetchImpl || (scope.fetch ? scope.fetch.bind(scope) : null);
      this.context = null;
      this.buffers = new Map();
      this.pending = new Map();
      this.current = null;
      this.token = 0;
    }

    _resumeContext() {
      if (!this.AudioContextClass) throw new Error('当前浏览器不支持 Web Audio');
      if (!this.context) this.context = new this.AudioContextClass();
      if (this.context.state !== 'running') return Promise.resolve(this.context.resume());
      return Promise.resolve();
    }

    _load(url) {
      if (this.buffers.has(url)) return Promise.resolve(this.buffers.get(url));
      if (this.pending.has(url)) return this.pending.get(url);
      if (!this.fetchImpl) return Promise.reject(new Error('当前浏览器无法加载音频'));
      const request = this.fetchImpl(url)
        .then(function (response) {
          if (!response.ok) throw new Error('音频加载失败（' + response.status + '）');
          return response.arrayBuffer();
        })
        .then(bytes => this.context.decodeAudioData(bytes))
        .then(buffer => {
          this.buffers.set(url, buffer);
          this.pending.delete(url);
          return buffer;
        }, error => {
          this.pending.delete(url);
          throw error;
        });
      this.pending.set(url, request);
      return request;
    }

    async play(url, rate) {
      const token = ++this.token;
      this._stopCurrent();
      const resumed = this._resumeContext();
      await resumed;
      const buffer = await this._load(url);
      if (token !== this.token) return false;
      if (this.context.state !== 'running') await this.context.resume();
      if (token !== this.token) return false;

      return new Promise(resolve => {
        const source = this.context.createBufferSource();
        let settled = false;
        const finish = result => {
          if (settled) return;
          settled = true;
          if (this.current && this.current.source === source) this.current = null;
          resolve(result);
        };
        source.buffer = buffer;
        source.playbackRate.value = rate || 1;
        source.connect(this.context.destination);
        source.onended = function () { finish(token === this.token); }.bind(this);
        this.current = { source: source, finish: finish };
        source.start(0);
      });
    }

    async playPart(url, rate, seconds) {
      const token = ++this.token;
      this._stopCurrent();
      await this._resumeContext();
      const buffer = await this._load(url);
      if (token !== this.token) return false;
      if (this.context.state !== 'running') await this.context.resume();
      if (token !== this.token) return false;

      const duration = Math.max(0.06, Math.min(seconds || 0.18, buffer.duration));
      const rateValue = rate || 1;
      const realDuration = duration / rateValue;
      return new Promise(resolve => {
        const source = this.context.createBufferSource();
        const gain = this.context.createGain();
        let settled = false;
        const finish = result => {
          if (settled) return;
          settled = true;
          if (this.current && this.current.source === source) this.current = null;
          resolve(result);
        };
        source.buffer = buffer;
        source.playbackRate.value = rateValue;
        source.connect(gain);
        gain.connect(this.context.destination);
        const now = this.context.currentTime;
        gain.gain.setValueAtTime(1, now);
        gain.gain.setValueAtTime(1, now + Math.max(0, realDuration - 0.04));
        gain.gain.linearRampToValueAtTime(0, now + realDuration);
        source.onended = function () { finish(token === this.token); }.bind(this);
        this.current = { source: source, finish: finish };
        source.start(0, 0, duration);
      });
    }

    _stopCurrent() {
      const current = this.current;
      if (!current) return;
      this.current = null;
      current.source.onended = null;
      try { current.source.stop(); } catch (error) {}
      current.finish(false);
    }

    stop() {
      this.token++;
      this._stopCurrent();
    }
  }

  return NLAudioPlayer;
});

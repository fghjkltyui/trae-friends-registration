import { Calendar, MapPin, Clock, Sparkles } from 'lucide-react';
import { motion } from 'framer-motion';

export function Hero() {
  return (
    <div className="relative pt-20 pb-12 overflow-hidden">
      {/* Background Effects */}
      <div className="absolute top-0 left-1/2 -translate-x-1/2 w-full max-w-3xl h-full pointer-events-none">
        <div className="absolute top-1/4 left-1/4 w-64 h-64 bg-indigo-600/20 rounded-full blur-[100px] mix-blend-screen" />
        <div className="absolute bottom-1/4 right-1/4 w-64 h-64 bg-blue-500/20 rounded-full blur-[100px] mix-blend-screen" />
      </div>

      <div className="relative z-10 max-w-4xl mx-auto px-6 text-center">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6 }}
        >
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/5 border border-white/10 text-sm text-indigo-300 mb-6 backdrop-blur-sm">
            <Sparkles className="w-4 h-4" />
            <span>TRAE Meetup · 诚邀探索 AI 编程</span>
          </div>
          
          <h1 className="text-4xl md:text-6xl font-bold tracking-tight text-white mb-6">
            TRAE Friends <span className="text-transparent bg-clip-text bg-gradient-to-r from-indigo-400 to-blue-400">@清远</span>
          </h1>
          
          <p className="text-zinc-400 text-lg md:text-xl max-w-2xl mx-auto leading-relaxed mb-10">
            由 TRAE Fellow 发起，面向本地开发者与 AI 爱好者的城市社区活动。带上你的灵感与想法，现场交流经验、分享思考、结识新伙伴！
          </p>
        </motion.div>

        <motion.div 
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, delay: 0.2 }}
          className="grid grid-cols-1 md:grid-cols-3 gap-4 text-left"
        >
          <div className="p-5 rounded-2xl bg-white/[0.02] border border-white/5 backdrop-blur-sm flex flex-col gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-500/20 flex items-center justify-center text-indigo-400">
              <Calendar className="w-5 h-5" />
            </div>
            <div>
              <div className="text-sm text-zinc-500 mb-1">活动时间</div>
              <div className="text-zinc-200 font-medium">2月7日（周六）<br/>13:30 - 17:30</div>
            </div>
          </div>
          
          <div className="p-5 rounded-2xl bg-white/[0.02] border border-white/5 backdrop-blur-sm flex flex-col gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-500/20 flex items-center justify-center text-blue-400">
              <MapPin className="w-5 h-5" />
            </div>
            <div>
              <div className="text-sm text-zinc-500 mb-1">活动地点</div>
              <div className="text-zinc-200 font-medium">维也纳酒店(清远城市广场连江路店)</div>
            </div>
          </div>

          <div className="p-5 rounded-2xl bg-white/[0.02] border border-white/5 backdrop-blur-sm flex flex-col gap-3">
            <div className="w-10 h-10 rounded-xl bg-purple-500/20 flex items-center justify-center text-purple-400">
              <Clock className="w-5 h-5" />
            </div>
            <div>
              <div className="text-sm text-zinc-500 mb-1">活动流程</div>
              <div className="text-zinc-200 font-medium">主题分享 · 开放麦<br/>Demo 演示 · 茶歇交流</div>
            </div>
          </div>
        </motion.div>
      </div>
    </div>
  );
}

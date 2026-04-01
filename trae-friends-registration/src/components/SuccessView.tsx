import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { CheckCircle2, MessageCircle, ArrowLeft, X } from 'lucide-react';

export function SuccessView({ onReset }: { onReset: () => void }) {
  const [showQR, setShowQR] = useState(false);

  return (
    <>
      <motion.div 
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        className="max-w-2xl mx-auto px-6 py-24 text-center"
      >
        <div className="bg-zinc-900/50 border border-zinc-800 rounded-3xl p-8 md:p-16 backdrop-blur-xl shadow-2xl">
          <motion.div
            initial={{ scale: 0 }}
            animate={{ scale: 1 }}
            transition={{ type: "spring", damping: 20, stiffness: 100, delay: 0.2 }}
            className="w-24 h-24 bg-green-500/10 rounded-full flex items-center justify-center mx-auto mb-8"
          >
            <CheckCircle2 className="w-12 h-12 text-green-400" />
          </motion.div>
          
          <h2 className="text-3xl font-bold text-white mb-4">报名已提交</h2>
          <p className="text-zinc-400 text-lg mb-8">
            感谢您的参与！报名是否通过的结果将以短信的方式进行发送。
          </p>

          <div className="bg-white/[0.03] border border-white/5 rounded-2xl p-6 mb-10">
            <div className="flex items-center justify-center w-12 h-12 bg-indigo-500/20 rounded-xl mx-auto mb-4">
              <MessageCircle className="w-6 h-6 text-indigo-400" />
            </div>
            <h3 className="text-xl font-semibold text-white mb-2">加入交流社区</h3>
            <p className="text-zinc-400 text-sm mb-6">
              获取更多活动信息，与讲师、其他参会者一起交流、学习、成长！
            </p>
            <button 
              onClick={() => setShowQR(true)}
              className="px-6 py-3 bg-indigo-500 hover:bg-indigo-600 text-white font-medium rounded-xl transition-colors w-full sm:w-auto"
            >
              点击加入 TRAE Friends 交流群
            </button>
          </div>

          <button 
            onClick={onReset}
            className="inline-flex items-center gap-2 text-zinc-500 hover:text-zinc-300 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            返回重新填写
          </button>
        </div>
      </motion.div>

      {/* QR Code Modal */}
      <AnimatePresence>
        {showQR && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
            onClick={() => setShowQR(false)}
          >
            <motion.div
              initial={{ scale: 0.95, opacity: 0, y: 20 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.95, opacity: 0, y: 20 }}
              onClick={(e) => e.stopPropagation()}
              className="relative bg-white rounded-3xl p-8 max-w-sm w-full shadow-2xl overflow-hidden"
            >
              <button 
                onClick={() => setShowQR(false)}
                className="absolute top-4 right-4 p-2 text-zinc-400 hover:text-zinc-600 bg-zinc-100 hover:bg-zinc-200 rounded-full transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
              
              <div className="text-center">
                <h3 className="text-xl font-bold text-zinc-900 mb-2">扫码加入群聊</h3>
                <p className="text-zinc-500 text-sm mb-6">TRAE Friends @清远 交流社区</p>
                
                <div className="aspect-square w-full max-w-[280px] mx-auto bg-zinc-50 rounded-2xl flex items-center justify-center p-4 border border-zinc-100">
                  <img 
                    src="/trae-friends-qingyuan-qr.png" 
                    alt="TRAE Friends @清远 微信群二维码"
                    className="w-full h-full object-contain mix-blend-multiply"
                    onError={(e) => {
                      // 降级显示：如果图片加载失败，显示提示
                      (e.target as HTMLImageElement).style.display = 'none';
                      const parent = (e.target as HTMLImageElement).parentElement;
                      if (parent) {
                        const div = document.createElement('div');
                        div.className = 'text-zinc-400 text-sm flex flex-col items-center gap-2';
                        div.innerHTML = `
                          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="18" height="18" x="3" y="3" rx="2" ry="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/></svg>
                          <span>二维码图片加载中...<br/>(您可以替换 public 目录下的二维码)</span>
                        `;
                        parent.appendChild(div);
                      }
                    }}
                  />
                </div>
                
                <p className="text-zinc-400 text-xs mt-6">该二维码7天内有效，重新进入将更新</p>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}

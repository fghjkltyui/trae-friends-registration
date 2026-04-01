import { useState } from 'react';
import { motion } from 'framer-motion';
import { Lock, ArrowLeft, ArrowRight, AlertCircle } from 'lucide-react';
import clsx from 'clsx';

interface AdminLoginProps {
  onLogin: (token: string) => void;
  onBack: () => void;
}

export function AdminLogin({ onLogin, onBack }: AdminLoginProps) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password) {
      setError('请输入管理密码');
      return;
    }

    setError('');
    setIsLoading(true);

    try {
      // For simple demo, check against env variable directly
      // In production, this should use Supabase Auth
      if (password === import.meta.env.VITE_ADMIN_PASSWORD) {
        onLogin('authenticated');
      } else {
        setError('密码错误，请重试');
      }
    } catch (err) {
      setError('登录错误，请稍后重试');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <motion.div 
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className="min-h-[80vh] flex items-center justify-center px-6"
    >
      <div className="w-full max-w-md">
        <button 
          onClick={onBack}
          className="inline-flex items-center gap-2 text-zinc-400 hover:text-white mb-8 transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          返回报名页
        </button>

        <div className="bg-zinc-900/50 border border-zinc-800 rounded-3xl p-8 backdrop-blur-xl shadow-2xl">
          <div className="w-12 h-12 bg-indigo-500/20 rounded-2xl flex items-center justify-center mb-6">
            <Lock className="w-6 h-6 text-indigo-400" />
          </div>
          
          <h2 className="text-2xl font-bold text-white mb-2">管理后台</h2>
          <p className="text-zinc-400 text-sm mb-8">
            请输入管理员密码以查看报名数据
          </p>

          <form onSubmit={handleSubmit} className="space-y-6">
            <div className="space-y-2">
              <label className="text-sm font-medium text-zinc-300">管理员密码</label>
              <input
                type="password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  setError('');
                }}
                placeholder="••••••••"
                className={clsx(
                  "w-full bg-zinc-950/50 border rounded-xl px-4 py-3.5 text-white placeholder:text-zinc-600 outline-none transition-all",
                  error 
                    ? "border-red-500/50 focus:border-red-500 focus:ring-1 focus:ring-red-500/20" 
                    : "border-zinc-800 focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500/20 hover:border-zinc-700"
                )}
              />
              {error && (
                <motion.div 
                  initial={{ opacity: 0, y: -5 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="flex items-center gap-1.5 text-red-400 text-sm mt-2"
                >
                  <AlertCircle className="w-4 h-4" />
                  <span>{error}</span>
                </motion.div>
              )}
            </div>

            <button
              type="submit"
              disabled={isLoading}
              className="w-full relative group inline-flex items-center justify-center gap-2 px-8 py-3.5 bg-indigo-500 text-white font-medium rounded-xl overflow-hidden transition-all active:scale-[0.98] disabled:opacity-70 disabled:cursor-not-allowed hover:bg-indigo-600"
            >
              {isLoading ? (
                <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
              ) : (
                <>
                  <span>验证并进入</span>
                  <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
                </>
              )}
            </button>
          </form>
        </div>
      </div>
    </motion.div>
  );
}

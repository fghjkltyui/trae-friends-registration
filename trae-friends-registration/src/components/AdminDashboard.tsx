import { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { Users, Download, Loader2, ArrowLeft } from 'lucide-react';
import { supabase } from '../lib/supabase';

interface RegistrationRecord {
  id: number;
  created_at: string;
  name: string;
  phone: string;
  company: string;
  position: string;
  trae_usage: string;
  ide_tools: string;
  speaker_intent: string;
  volunteer_intent: string;
  additional_info: string;
}

export function AdminDashboard({ token, onBack, onLogout }: { token: string, onBack: () => void, onLogout: () => void }) {
  const [registrations, setRegistrations] = useState<RegistrationRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    fetchRegistrations();
  }, []);

  const fetchRegistrations = async () => {
    try {
      const { data, error } = await supabase
        .from('registrations')
        .select('*')
        .order('created_at', { ascending: false });

      if (error) {
        throw error;
      }

      setRegistrations(data || []);
    } catch (error) {
      console.error('Failed to fetch registrations:', error);
      setError('获取数据失败');
    } finally {
      setIsLoading(false);
    }
  };

  const handleExport = () => {
    const headers = ['ID', '报名时间', '姓名', '电话', '公司', '岗位', 'TRAE使用频率', 'IDE工具', '讲师意向', '志愿者意向', '补充信息'];
    const csvContent = [
      headers.join(','),
      ...registrations.map(r => [
        r.id,
        new Date(r.created_at).toLocaleString(),
        r.name,
        r.phone,
        `"${r.company}"`,
        `"${r.position}"`,
        r.trae_usage,
        `"${r.ide_tools}"`,
        `"${r.speaker_intent}"`,
        r.volunteer_intent,
        `"${r.additional_info || ''}"`
      ].join(','))
    ].join('\n');

    const blob = new Blob(['\ufeff' + csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `TRAE_Friends_报名数据_${new Date().toISOString().split('T')[0]}.csv`;
    link.click();
  };

  return (
    <motion.div 
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className="max-w-7xl mx-auto px-6 py-12"
    >
      <div className="flex items-center justify-between mb-8">
        <div>
          <button 
            onClick={onBack}
            className="inline-flex items-center gap-2 text-zinc-400 hover:text-white mb-4 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            返回报名页
          </button>
          <h1 className="text-3xl font-bold text-white flex items-center gap-3">
            <Users className="w-8 h-8 text-indigo-400" />
            报名数据管理
          </h1>
          <p className="text-zinc-400 mt-2">共 {registrations.length} 人报名</p>
        </div>
        
        <div className="flex gap-3">
          <button
            onClick={handleExport}
            disabled={registrations.length === 0}
            className="inline-flex items-center gap-2 px-4 py-2 bg-indigo-500/10 text-indigo-400 border border-indigo-500/20 rounded-lg hover:bg-indigo-500/20 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Download className="w-4 h-4" />
            导出 CSV
          </button>
          <button
            onClick={onLogout}
            className="inline-flex items-center gap-2 px-4 py-2 bg-zinc-800/50 text-zinc-400 border border-zinc-700/50 rounded-lg hover:bg-zinc-800 hover:text-zinc-300 transition-colors"
          >
            退出登录
          </button>
        </div>
      </div>

      {error && (
        <div className="mb-6 p-4 bg-red-500/10 border border-red-500/20 rounded-xl text-red-400">
          {error}
        </div>
      )}

      <div className="bg-zinc-900/50 border border-zinc-800 rounded-2xl overflow-hidden backdrop-blur-xl">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm text-zinc-300">
            <thead className="text-xs text-zinc-400 uppercase bg-zinc-800/50">
              <tr>
                <th className="px-6 py-4">报名时间</th>
                <th className="px-6 py-4">姓名</th>
                <th className="px-6 py-4">联系方式</th>
                <th className="px-6 py-4">公司/岗位</th>
                <th className="px-6 py-4">TRAE 使用频率</th>
                <th className="px-6 py-4">意向调查</th>
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                <tr>
                  <td colSpan={6} className="px-6 py-12 text-center text-zinc-500">
                    <Loader2 className="w-6 h-6 animate-spin mx-auto mb-2" />
                    加载数据中...
                  </td>
                </tr>
              ) : registrations.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-6 py-12 text-center text-zinc-500">
                    暂无报名数据
                  </td>
                </tr>
              ) : (
                registrations.map((record) => (
                  <tr key={record.id} className="border-b border-zinc-800/50 hover:bg-white/[0.02] transition-colors">
                    <td className="px-6 py-4 whitespace-nowrap">
                      {new Date(record.created_at).toLocaleString('zh-CN', { 
                        month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit'
                      })}
                    </td>
                    <td className="px-6 py-4 font-medium text-zinc-200">{record.name}</td>
                    <td className="px-6 py-4">{record.phone}</td>
                    <td className="px-6 py-4">
                      <div className="flex flex-col">
                        <span className="text-zinc-200">{record.company}</span>
                        <span className="text-zinc-500 text-xs">{record.position}</span>
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <span className="inline-flex items-center px-2 py-1 rounded-md bg-indigo-500/10 text-indigo-300 text-xs border border-indigo-500/20">
                        {record.trae_usage}
                      </span>
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex flex-col gap-1 text-xs">
                        <div>讲师: <span className={record.speaker_intent !== '否' ? 'text-green-400' : 'text-zinc-500'}>{record.speaker_intent.substring(0, 10)}{record.speaker_intent.length > 10 ? '...' : ''}</span></div>
                        <div>志愿者: <span className={record.volunteer_intent === '是' ? 'text-green-400' : 'text-zinc-500'}>{record.volunteer_intent}</span></div>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </motion.div>
  );
}

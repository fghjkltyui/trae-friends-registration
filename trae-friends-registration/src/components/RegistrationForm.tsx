import { useState } from 'react';
import { motion } from 'framer-motion';
import { CheckCircle2, AlertCircle, Send, ArrowRight } from 'lucide-react';
import clsx from 'clsx';
import { supabase } from '../lib/supabase';

export interface RegistrationData {
  name: string;
  phone: string;
  company: string;
  position: string;
  traeUsage: string;
  ideTools: string;
  speakerIntent: string;
  volunteerIntent: string;
  additionalInfo: string;
}

interface RegistrationFormProps {
  onSubmit: (data: RegistrationData) => void;
}

const USAGE_OPTIONS = [
  { label: '从未使用过', desc: '仅知道但未实际操作' },
  { label: '偶尔使用', desc: '每月1-2次，主要试用基础功能' },
  { label: '经常使用', desc: '每周3-5次，用于简单场景如代码生成/补全' },
  { label: '高频使用', desc: '每天1-2次，覆盖日常开发场景' },
  { label: '深度依赖', desc: '每天多次，用于复杂项目开发/重构' }
];

export function RegistrationForm({ onSubmit }: RegistrationFormProps) {
  const [formData, setFormData] = useState<RegistrationData>({
    name: '',
    phone: '',
    company: '',
    position: '',
    traeUsage: '',
    ideTools: '',
    speakerIntent: '',
    volunteerIntent: '',
    additionalInfo: ''
  });

  const [errors, setErrors] = useState<Partial<Record<keyof RegistrationData, string>>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);

  const validate = () => {
    const newErrors: Partial<Record<keyof RegistrationData, string>> = {};
    if (!formData.name.trim()) newErrors.name = '请输入您的姓名';
    if (!formData.phone.trim() || !/^1[3-9]\d{9}$/.test(formData.phone)) newErrors.phone = '请输入有效的手机号码';
    if (!formData.company.trim()) newErrors.company = '请输入您所在的公司/机构';
    if (!formData.position.trim()) newErrors.position = '请输入您的职业/岗位';
    if (!formData.traeUsage) newErrors.traeUsage = '请选择使用频率';
    if (!formData.ideTools.trim()) newErrors.ideTools = '请输入您使用的IDE工具';
    if (!formData.speakerIntent.trim()) newErrors.speakerIntent = '请输入您的分享意向（或填无）';
    if (!formData.volunteerIntent) newErrors.volunteerIntent = '请选择是否愿意成为志愿者';

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (validate()) {
      setIsSubmitting(true);
      try {
        const { error } = await supabase
          .from('registrations')
          .insert([
            {
              name: formData.name,
              phone: formData.phone,
              company: formData.company,
              position: formData.position,
              trae_usage: formData.traeUsage,
              ide_tools: formData.ideTools,
              speaker_intent: formData.speakerIntent,
              volunteer_intent: formData.volunteerIntent,
              additional_info: formData.additionalInfo
            }
          ]);

        if (error) {
          throw error;
        }

        onSubmit(formData);
      } catch (error) {
        console.error('Submit error:', error);
        alert('提交失败，请稍后重试');
      } finally {
        setIsSubmitting(false);
      }
    } else {
      // Scroll to first error
      const firstError = document.querySelector('.error-text');
      firstError?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target;
    setFormData(prev => ({ ...prev, [name]: value }));
    if (errors[name as keyof RegistrationData]) {
      setErrors(prev => ({ ...prev, [name]: undefined }));
    }
  };

  return (
    <motion.div 
      initial={{ opacity: 0, y: 30 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.6, delay: 0.4 }}
      className="max-w-3xl mx-auto px-6 pb-24"
    >
      <div className="bg-zinc-900/50 border border-zinc-800 rounded-3xl p-6 md:p-10 backdrop-blur-xl shadow-2xl shadow-black/50">
        <div className="mb-8">
          <h2 className="text-2xl font-semibold text-white mb-2">填写报名信息</h2>
          <p className="text-zinc-400 text-sm">报名结果将以短信方式发送，请确保信息准确。</p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-8">
          {/* 基础信息 */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <Field label="您的姓名" error={errors.name} required>
              <input
                type="text"
                name="name"
                value={formData.name}
                onChange={handleChange}
                placeholder="张三"
                className={inputClasses(!!errors.name)}
              />
            </Field>
            
            <Field label="联系电话" error={errors.phone} required>
              <input
                type="tel"
                name="phone"
                value={formData.phone}
                onChange={handleChange}
                placeholder="13800138000"
                className={inputClasses(!!errors.phone)}
              />
            </Field>

            <Field label="所在的公司/机构" error={errors.company} required>
              <input
                type="text"
                name="company"
                value={formData.company}
                onChange={handleChange}
                placeholder="输入公司名称"
                className={inputClasses(!!errors.company)}
              />
            </Field>

            <Field label="您的职业/岗位" error={errors.position} required>
              <input
                type="text"
                name="position"
                value={formData.position}
                onChange={handleChange}
                placeholder="如：前端开发工程师"
                className={inputClasses(!!errors.position)}
              />
            </Field>
          </div>

          <div className="h-px w-full bg-gradient-to-r from-transparent via-zinc-800 to-transparent my-8" />

          {/* 意向统计 */}
          <div className="space-y-8">
            <Field label="您日常使用 TRAE 的频率" error={errors.traeUsage} required>
              <div className="grid grid-cols-1 gap-3 mt-3">
                {USAGE_OPTIONS.map(opt => (
                  <label 
                    key={opt.label}
                    className={clsx(
                      "flex items-start gap-3 p-4 rounded-xl border cursor-pointer transition-all duration-200",
                      formData.traeUsage === opt.label 
                        ? "bg-indigo-500/10 border-indigo-500/50 ring-1 ring-indigo-500/20" 
                        : "bg-zinc-900/50 border-zinc-800 hover:border-zinc-700 hover:bg-zinc-800/50"
                    )}
                  >
                    <div className="mt-0.5 relative flex items-center justify-center">
                      <input 
                        type="radio" 
                        name="traeUsage" 
                        value={opt.label}
                        checked={formData.traeUsage === opt.label}
                        onChange={handleChange}
                        className="sr-only" 
                      />
                      <div className={clsx(
                        "w-5 h-5 rounded-full border flex items-center justify-center transition-colors",
                        formData.traeUsage === opt.label ? "border-indigo-400" : "border-zinc-600"
                      )}>
                        {formData.traeUsage === opt.label && <div className="w-2.5 h-2.5 rounded-full bg-indigo-400" />}
                      </div>
                    </div>
                    <div>
                      <div className={clsx("font-medium transition-colors", formData.traeUsage === opt.label ? "text-indigo-300" : "text-zinc-200")}>
                        {opt.label}
                      </div>
                      <div className="text-zinc-500 text-sm mt-0.5">{opt.desc}</div>
                    </div>
                  </label>
                ))}
              </div>
            </Field>

            <Field label="您和您的公司当前在使用哪些IDE工具？" error={errors.ideTools} required>
              <input
                type="text"
                name="ideTools"
                value={formData.ideTools}
                onChange={handleChange}
                placeholder="如：VS Code, Cursor, WebStorm 等"
                className={inputClasses(!!errors.ideTools)}
              />
            </Field>

            <Field 
              label="是否希望报名本次活动的 speaker？" 
              description="若可以，请简单介绍下自己以及希望分享的主题与内容。需要准备5分钟左右的分享内容与PPT，主题围绕TRAE或AI编程相关；也可现场演示用TRAE制作的Demo/产品。"
              error={errors.speakerIntent} 
              required
            >
              <textarea
                name="speakerIntent"
                value={formData.speakerIntent}
                onChange={handleChange}
                rows={3}
                placeholder="如不希望，请填写“否”；如希望，请简述分享主题..."
                className={clsx(inputClasses(!!errors.speakerIntent), "resize-none py-3")}
              />
            </Field>

            <Field 
              label="您是否愿意成为后续 TRAE Friends 活动的志愿者？" 
              description="欢迎一起组织 AI Coding 交流与实践活动，可获得专属证书及TRAE精美周边。"
              error={errors.volunteerIntent} 
              required
            >
              <div className="flex gap-4 mt-3">
                {['是', '否'].map(opt => (
                  <label 
                    key={opt}
                    className={clsx(
                      "flex-1 flex items-center gap-3 p-4 rounded-xl border cursor-pointer transition-all duration-200",
                      formData.volunteerIntent === opt 
                        ? "bg-indigo-500/10 border-indigo-500/50 ring-1 ring-indigo-500/20" 
                        : "bg-zinc-900/50 border-zinc-800 hover:border-zinc-700 hover:bg-zinc-800/50"
                    )}
                  >
                    <div className="relative flex items-center justify-center">
                      <input 
                        type="radio" 
                        name="volunteerIntent" 
                        value={opt}
                        checked={formData.volunteerIntent === opt}
                        onChange={handleChange}
                        className="sr-only" 
                      />
                      <div className={clsx(
                        "w-5 h-5 rounded-full border flex items-center justify-center transition-colors",
                        formData.volunteerIntent === opt ? "border-indigo-400" : "border-zinc-600"
                      )}>
                        {formData.volunteerIntent === opt && <div className="w-2.5 h-2.5 rounded-full bg-indigo-400" />}
                      </div>
                    </div>
                    <div className={clsx("font-medium transition-colors", formData.volunteerIntent === opt ? "text-indigo-300" : "text-zinc-200")}>
                      {opt}
                    </div>
                  </label>
                ))}
              </div>
            </Field>

            <Field label="任何您想补充的信息或者材料" error={errors.additionalInfo}>
              <textarea
                name="additionalInfo"
                value={formData.additionalInfo}
                onChange={handleChange}
                rows={2}
                placeholder="选填"
                className={clsx(inputClasses(false), "resize-none py-3")}
              />
            </Field>
          </div>

          <div className="pt-6 flex justify-end">
            <button
              type="submit"
              disabled={isSubmitting}
              className="relative group w-full md:w-auto inline-flex items-center justify-center gap-2 px-8 py-4 bg-white text-zinc-950 font-semibold rounded-xl overflow-hidden transition-transform active:scale-[0.98] disabled:opacity-70 disabled:cursor-not-allowed"
            >
              <div className="absolute inset-0 bg-gradient-to-r from-indigo-100 to-blue-100 opacity-0 group-hover:opacity-100 transition-opacity" />
              {isSubmitting ? (
                <>
                  <div className="w-5 h-5 border-2 border-zinc-950/30 border-t-zinc-950 rounded-full animate-spin" />
                  <span>提交中...</span>
                </>
              ) : (
                <>
                  <span>立即报名</span>
                  <ArrowRight className="w-5 h-5" />
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </motion.div>
  );
}

function Field({ 
  label, 
  description, 
  error, 
  required, 
  children 
}: { 
  label: string; 
  description?: string;
  error?: string; 
  required?: boolean; 
  children: React.ReactNode 
}) {
  return (
    <div className="flex flex-col gap-2">
      <label className="text-zinc-200 font-medium flex items-center gap-1">
        {label}
        {required && <span className="text-red-400 ml-1">*</span>}
      </label>
      {description && <p className="text-sm text-zinc-500 leading-relaxed mb-1">{description}</p>}
      {children}
      {error && (
        <div className="error-text flex items-center gap-1.5 text-red-400 text-sm mt-1 animate-in fade-in slide-in-from-top-1">
          <AlertCircle className="w-4 h-4" />
          <span>{error}</span>
        </div>
      )}
    </div>
  );
}

const inputClasses = (hasError: boolean) => clsx(
  "w-full bg-zinc-950/50 border rounded-xl px-4 py-3.5 text-zinc-100 placeholder:text-zinc-600 outline-none transition-all duration-200",
  "focus:ring-2 focus:ring-offset-0",
  hasError 
    ? "border-red-500/50 focus:border-red-500 focus:ring-red-500/20 bg-red-500/5" 
    : "border-zinc-800 focus:border-indigo-500/50 focus:ring-indigo-500/20 hover:border-zinc-700"
);

import { useState } from 'react';
import { Settings } from 'lucide-react';
import { Hero } from './components/Hero';
import { RegistrationForm, RegistrationData } from './components/RegistrationForm';
import { SuccessView } from './components/SuccessView';
import { AdminDashboard } from './components/AdminDashboard';
import { AdminLogin } from './components/AdminLogin';

function App() {
  const [isSuccess, setIsSuccess] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [adminToken, setAdminToken] = useState('');

  const handleSubmit = (data: RegistrationData) => {
    console.log('Submitted Data:', data);
    setIsSuccess(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleLogout = () => {
    setAdminToken('');
    setIsAdmin(false);
  };

  return (
    <main className="min-h-screen relative selection:bg-indigo-500/30">
      {/* Global Background */}
      <div className="fixed inset-0 z-0 bg-[url('https://grainy-gradients.vercel.app/noise.svg')] opacity-[0.03] mix-blend-overlay pointer-events-none" />
      <div className="fixed inset-0 z-0 bg-gradient-to-b from-zinc-950 via-[#0a0a0f] to-zinc-950 pointer-events-none -z-10" />

      {/* Admin Toggle Button (For demo purposes only) */}
      {!isAdmin && (
        <button 
          onClick={() => setIsAdmin(true)}
          className="fixed bottom-6 right-6 z-50 p-3 bg-zinc-900/80 border border-zinc-800 rounded-full text-zinc-500 hover:text-indigo-400 hover:border-indigo-500/50 backdrop-blur-sm transition-all"
          title="进入管理后台"
        >
          <Settings className="w-5 h-5" />
        </button>
      )}

      <div className="relative z-10">
        {isAdmin ? (
          adminToken ? (
            <AdminDashboard 
              token={adminToken} 
              onBack={() => setIsAdmin(false)} 
              onLogout={handleLogout} 
            />
          ) : (
            <AdminLogin 
              onLogin={setAdminToken} 
              onBack={() => setIsAdmin(false)} 
            />
          )
        ) : !isSuccess ? (
          <>
            <Hero />
            <RegistrationForm onSubmit={handleSubmit} />
          </>
        ) : (
          <SuccessView onReset={() => setIsSuccess(false)} />
        )}
      </div>
      
      <footer className="relative z-10 py-8 text-center text-zinc-600 text-sm">
        <p>© {new Date().getFullYear()} TRAE. All rights reserved.</p>
      </footer>
    </main>
  );
}

export default App;

import React, { useState, useEffect, useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

const SAVED_LOGINS_KEY = 'artisans_saved_logins';

const readSavedLogins = () => {
  try {
    const raw = JSON.parse(localStorage.getItem(SAVED_LOGINS_KEY) || '[]');
    return Array.isArray(raw) ? raw.filter((u) => u && u.email) : [];
  } catch (e) {
    return [];
  }
};

const Login = () => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [adminPasscode, setAdminPasscode] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showAdminPasscode, setShowAdminPasscode] = useState(false);
  const [selectedRole, setSelectedRole] = useState('buyer');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  // Saved accounts dropdown (only populated after user has logged in before)
  const [savedLogins, setSavedLogins] = useState(() => readSavedLogins());
  const [showSavedDropdown, setShowSavedDropdown] = useState(false);
  const emailWrapperRef = useRef(null);

  // Forgot Password Modal State (Direct Reset, No OTP)
  const [showForgotModal, setShowForgotModal] = useState(false);
  const [forgotEmail, setForgotEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [forgotError, setForgotError] = useState('');
  const [forgotSuccess, setForgotSuccess] = useState('');
  const [forgotLoading, setForgotLoading] = useState(false);

  const { login, resetPassword } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    const handleOutsideClick = (e) => {
      if (emailWrapperRef.current && !emailWrapperRef.current.contains(e.target)) {
        setShowSavedDropdown(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  const isAdminMode = selectedRole === 'admin' || email.toLowerCase().trim() === 'admin@example.com';

  const handleSelectSavedAccount = (account) => {
    setEmail(account.email);
    setPassword(account.password || '');
    setSelectedRole(account.role || 'buyer');
    if (account.role === 'admin') {
      setAdminPasscode('shop_@');
    } else {
      setAdminPasscode('');
    }
    setError('');
    setShowSavedDropdown(false);
  };

  const handleRemoveSavedAccount = (e, targetEmail) => {
    e.stopPropagation();
    const updated = savedLogins.filter(
      (u) => u.email?.toLowerCase().trim() !== targetEmail.toLowerCase().trim()
    );
    setSavedLogins(updated);
    localStorage.setItem(SAVED_LOGINS_KEY, JSON.stringify(updated));
    if (updated.length === 0) {
      setShowSavedDropdown(false);
    }
  };

  const filteredSavedLogins = savedLogins.filter((u) => {
    const q = email.trim().toLowerCase();
    if (!q) return true;
    const exactMatch = savedLogins.some((item) => item.email.toLowerCase() === q);
    if (exactMatch) return true;
    return u.email.toLowerCase().includes(q);
  });

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (isAdminMode && adminPasscode !== 'shop_@') {
      setError('Invalid Admin Security Code! Default admin passcode shop_@ is required.');
      return;
    }

    setLoading(true);

    const res = await login(email, password, adminPasscode);
    setLoading(false);

    if (res.success) {
      setSavedLogins(readSavedLogins());
      setShowSavedDropdown(false);
      const storedUser = JSON.parse(localStorage.getItem('user') || '{}');
      if (storedUser.role === 'admin') {
        navigate('/admin/dashboard');
      } else if (storedUser.role === 'seller') {
        navigate('/seller/dashboard');
      } else {
        navigate('/');
      }
    } else {
      setError(res.message);
    }
  };

  // Direct Password Reset Handler (OTP Disabled)
  const handleResetPassword = async (e) => {
    e.preventDefault();
    setForgotError('');
    setForgotSuccess('');

    if (!forgotEmail) {
      setForgotError('Please enter your registered email address.');
      return;
    }

    if (newPassword.length < 6) {
      setForgotError('New password must be at least 6 characters long.');
      return;
    }

    if (newPassword !== confirmPassword) {
      setForgotError('Passwords do not match! Please check your input.');
      return;
    }

    setForgotLoading(true);
    const res = await resetPassword(forgotEmail, '', newPassword);
    setForgotLoading(false);

    if (res.success) {
      setForgotSuccess('Password updated successfully! You can now log in with your new password.');
      setEmail(forgotEmail);
      setPassword(newPassword);
      setSavedLogins(readSavedLogins());
      setTimeout(() => {
        setShowForgotModal(false);
        setForgotEmail('');
        setNewPassword('');
        setConfirmPassword('');
        setForgotSuccess('');
      }, 2000);
    } else {
      setForgotError(res.message || 'Failed to reset password. Please check your email address.');
    }
  };

  return (
    <div className="max-w-md mx-auto px-4 py-12">
      <div className="bg-white rounded-3xl p-8 border border-amber-100 shadow-xl space-y-6">
        
        <div className="text-center space-y-2">
          <div className="w-12 h-12 bg-amber-800 text-white rounded-2xl flex items-center justify-center mx-auto text-xl font-bold shadow-md">
            <i className="fa-solid fa-shapes"></i>
          </div>
          <h2 className="font-serif-title text-2xl font-bold text-gray-900">Welcome Back</h2>
          <p className="text-xs text-gray-500">Sign in with your registered account credentials</p>
        </div>

        {error && <div className="p-3 bg-red-50 text-red-700 rounded-xl text-xs font-semibold">{error}</div>}

        <form onSubmit={handleSubmit} autoComplete="on" className="space-y-4">
          <div ref={emailWrapperRef} className="relative">
            <label htmlFor="login-email" className="block text-xs font-bold text-gray-700 mb-1">Email Address</label>
            <input
              id="login-email"
              name="email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onFocus={() => {
                if (savedLogins.length > 0) setShowSavedDropdown(true);
              }}
              onClick={() => {
                if (savedLogins.length > 0) setShowSavedDropdown(true);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Escape') setShowSavedDropdown(false);
              }}
              onChange={(e) => {
                setEmail(e.target.value);
                if (savedLogins.length > 0) setShowSavedDropdown(true);
              }}
              placeholder="name@example.com"
              className="w-full p-3 bg-amber-50/40 border border-amber-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-amber-800"
            />

            {showSavedDropdown && filteredSavedLogins.length > 0 && (
              <div className="absolute left-0 right-0 top-full mt-2 z-40 bg-neutral-900 text-white rounded-2xl shadow-2xl border border-neutral-700 overflow-hidden animate-fadeIn">
                <div className="max-h-56 overflow-y-auto divide-y divide-neutral-800">
                  {filteredSavedLogins.map((u) => (
                    <div
                      key={u.email}
                      onClick={() => handleSelectSavedAccount(u)}
                      className="px-3.5 py-2.5 flex items-center justify-between gap-3 hover:bg-neutral-800 cursor-pointer transition-colors group"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-7 h-7 rounded-full bg-neutral-800 group-hover:bg-neutral-700 flex items-center justify-center shrink-0 text-neutral-300 text-xs">
                          <i className="fa-solid fa-globe"></i>
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-white truncate">{u.email}</p>
                          <p className="text-[11px] text-neutral-400 tracking-widest leading-tight">
                            {'•'.repeat(Math.min(Math.max(u.password?.length || 8, 6), 12))}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => handleRemoveSavedAccount(e, u.email)}
                        title="Remove saved account"
                        className="text-neutral-500 hover:text-red-400 text-xs px-1.5 py-1 rounded transition-colors cursor-pointer"
                      >
                        <i className="fa-solid fa-xmark"></i>
                      </button>
                    </div>
                  ))}
                </div>
                <div className="px-3.5 py-2 bg-neutral-950/70 border-t border-neutral-800 flex items-center justify-between text-[11px] text-neutral-400">
                  <span className="flex items-center gap-1.5">
                    <i className="fa-solid fa-key text-amber-400 text-[10px]"></i>
                    Saved login credentials
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setEmail('');
                      setPassword('');
                      setAdminPasscode('');
                      setSelectedRole('buyer');
                      setShowSavedDropdown(false);
                    }}
                    className="text-amber-400 hover:underline font-semibold cursor-pointer"
                  >
                    Use another
                  </button>
                </div>
              </div>
            )}
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label htmlFor="login-password" className="block text-xs font-bold text-gray-700">Password</label>
              <button
                type="button"
                onClick={() => {
                  setShowForgotModal(true);
                  setForgotEmail(email);
                  setNewPassword('');
                  setConfirmPassword('');
                  setForgotError('');
                  setForgotSuccess('');
                }}
                className="text-xs font-bold text-amber-800 hover:underline cursor-pointer"
              >
                Forgot Password?
              </button>
            </div>
            <div className="relative flex items-center">
              <input
                id="login-password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full p-3 pr-10 bg-amber-50/40 border border-amber-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-amber-800"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-3 text-gray-500 hover:text-amber-900 text-sm focus:outline-none transition-colors cursor-pointer"
                title={showPassword ? 'Hide Password' : 'Show Password'}
              >
                <i className={`fa-solid ${showPassword ? 'fa-eye-slash' : 'fa-eye'}`}></i>
              </button>
            </div>
          </div>

          {isAdminMode && (
            <div className="bg-purple-50 p-4 rounded-2xl border border-purple-200 space-y-2 animate-fadeIn">
              <div className="flex items-center justify-between">
                <label className="block text-xs font-extrabold text-purple-950 flex items-center gap-1.5">
                  <i className="fa-solid fa-key text-purple-700"></i> Admin Security Passcode *
                </label>
                <span className="text-[10px] bg-purple-200 text-purple-900 px-2 py-0.5 rounded-full font-bold">
                  Code: shop_@
                </span>
              </div>
              <div className="relative flex items-center">
                <input
                  type={showAdminPasscode ? 'text' : 'password'}
                  required
                  value={adminPasscode}
                  onChange={(e) => setAdminPasscode(e.target.value)}
                  placeholder="Enter default code (shop_@)"
                  className="w-full p-3 pr-10 bg-white border border-purple-300 rounded-xl text-xs font-mono font-bold text-purple-950 focus:outline-none focus:ring-2 focus:ring-purple-700"
                />
                <button
                  type="button"
                  onClick={() => setShowAdminPasscode(!showAdminPasscode)}
                  className="absolute right-3 text-purple-700 hover:text-purple-950 text-sm focus:outline-none transition-colors font-bold cursor-pointer"
                  title={showAdminPasscode ? 'Hide Passcode' : 'Show Passcode'}
                >
                  <i className={`fa-solid ${showAdminPasscode ? 'fa-eye-slash' : 'fa-eye'}`}></i>
                </button>
              </div>
              <p className="text-[10px] text-purple-700 font-semibold">
                Admin authentication required. Default code is <code className="bg-purple-200 px-1 py-0.5 rounded font-bold">shop_@</code>
              </p>
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3.5 bg-amber-800 text-white font-bold text-sm rounded-2xl shadow-lg hover:bg-amber-900 transition-all cursor-pointer"
          >
            {loading ? 'Authenticating...' : 'Sign In'}
          </button>
        </form>

        <p className="text-center text-xs text-gray-500">
          Don't have an account? <Link to="/register" className="font-bold text-amber-800 hover:underline">Register here</Link>
        </p>

      </div>

      {/* DIRECT FORGOT PASSWORD RESET MODAL (NO OTP) */}
      {showForgotModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-6 sm:p-8 max-w-md w-full border border-amber-100 shadow-2xl space-y-5 relative animate-fadeIn">
            
            <button
              type="button"
              onClick={() => setShowForgotModal(false)}
              className="absolute top-5 right-5 text-gray-400 hover:text-gray-700 text-lg w-8 h-8 rounded-full bg-gray-100 flex items-center justify-center transition-colors cursor-pointer"
            >
              <i className="fa-solid fa-xmark"></i>
            </button>

            <div className="text-center space-y-2">
              <div className="w-12 h-12 bg-amber-100 text-amber-800 rounded-2xl flex items-center justify-center mx-auto text-xl font-bold border border-amber-200">
                <i className="fa-solid fa-key text-amber-800"></i>
              </div>
              <h3 className="font-serif-title text-xl font-bold text-gray-900">Reset Your Password</h3>
              <p className="text-xs text-gray-500">
                Enter your registered email ID and your new password to reset your account credentials directly.
              </p>
            </div>

            {forgotError && (
              <div className="p-3 bg-red-50 text-red-700 rounded-xl text-xs font-bold border border-red-200">
                {forgotError}
              </div>
            )}

            {forgotSuccess && (
              <div className="p-3 bg-emerald-50 text-emerald-800 rounded-xl text-xs font-bold border border-emerald-200">
                {forgotSuccess}
              </div>
            )}

            <form onSubmit={handleResetPassword} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">Registered Email ID</label>
                <input
                  type="email"
                  required
                  value={forgotEmail}
                  onChange={(e) => setForgotEmail(e.target.value)}
                  placeholder="name@example.com"
                  className="w-full p-3 bg-amber-50/40 border border-amber-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-amber-800"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">New Password</label>
                <input
                  type="password"
                  required
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Minimum 6 characters"
                  className="w-full p-3 bg-amber-50/40 border border-amber-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-amber-800"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">Confirm New Password</label>
                <input
                  type="password"
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter new password"
                  className="w-full p-3 bg-amber-50/40 border border-amber-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-amber-800"
                />
              </div>

              <button
                type="submit"
                disabled={forgotLoading}
                className="w-full py-3.5 bg-emerald-800 text-white font-bold text-sm rounded-2xl shadow-lg hover:bg-emerald-900 transition-all cursor-pointer"
              >
                {forgotLoading ? 'Updating Password...' : 'Reset & Save New Password'}
              </button>
            </form>

          </div>
        </div>
      )}

    </div>
  );
};

export default Login;

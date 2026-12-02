import React,{useState,useEffect,useRef} from 'react';
import {createRoot} from 'react-dom/client';
import {ShieldCheck,Building2,Wallet,Users,Plus,RefreshCw,LogOut,Search,CalendarDays} from 'lucide-react';
import App from './main-app.jsx';
import PublicInvoicePage from './PublicInvoicePage.jsx';
import LandingPage from './LandingPage.jsx';
import './landing.css';
import './brand.css';
import './style.css';
import './saas.css';
async function request(url,options={}){const r=await fetch(url,{...options,headers:{'content-type':'application/json',...(options.headers||{})},credentials:'same-origin',cache:'no-store'});const v=await r.json().catch(()=>({error:'Unexpected response'}));if(!r.ok)throw new Error(v.error||'Request failed');return v;}
const post=(url,body)=>request(url,{method:'POST',body:JSON.stringify(body)});
const day=()=>new Date().toISOString().slice(0,10);
const rupees=p=>'₹'+(Number(p||0)/100).toLocaleString('en-IN',{minimumFractionDigits:2});
function ForgotPassword(){
 const [mobile,setMobile]=useState(''),[challenge,setChallenge]=useState(''),[otp,setOtp]=useState(''),[password,setPassword]=useState(''),[confirmPassword,setConfirmPassword]=useState(''),[message,setMessage]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const send=async e=>{e.preventDefault();setBusy(true);setError('');try{const r=await post('/api/password/forgot',{mobile});setMessage(r.message||'Request submitted');if(r.challenge)setChallenge(r.challenge)}catch(err){setError(err.message)}finally{setBusy(false)}};
 const reset=async e=>{e.preventDefault();setBusy(true);setError('');try{const r=await post('/api/password/reset',{challenge,otp,password,confirmPassword});setMessage(r.message);setChallenge('');setOtp('');setPassword('');setConfirmPassword('')}catch(err){setError(err.message)}finally{setBusy(false)}};
 return <main className="saas-login"><form className="saas-login-card" onSubmit={challenge?reset:send}><h1>Forgot Password</h1><p>OTP goes only to this mobile account's recovery email.</p><label>Registered Mobile<input required type="tel" pattern="[6-9][0-9]{9}" maxLength={10} value={mobile} disabled={!!challenge} onChange={e=>setMobile(e.target.value.replace(/\D/g,'').slice(0,10))}/></label>{challenge&&<><label>6-digit Email OTP<input required pattern="[0-9]{6}" maxLength={6} value={otp} onChange={e=>setOtp(e.target.value.replace(/\D/g,'').slice(0,6))}/></label><label>New Password<input type="password" minLength={12} required value={password} onChange={e=>setPassword(e.target.value)}/></label><label>Confirm Password<input type="password" required value={confirmPassword} onChange={e=>setConfirmPassword(e.target.value)}/></label></>}{error&&<p className="saas-error">{error}</p>}{message&&<p>{message}</p>}<button className="saas-primary" disabled={busy}>{busy?'Processing…':challenge?'Reset Password':'Send OTP'}</button><a href="/login">Back to Login</a></form></main>
}
function Login({onLogin,portal}){const[mobile,setMobile]=useState(''),[password,setPassword]=useState(''),[showPassword,setShowPassword]=useState(false),[error,setError]=useState(''),[loading,setLoading]=useState(false);return <main className="saas-login"><form className="saas-login-card" onSubmit={async e=>{e.preventDefault();setLoading(true);setError('');try{await post('/api/login',{mobile,password});const identity=await request('/api/me');if((portal==='admin'&&identity.role!=='superadmin')||(portal==='franchise'&&identity.role==='superadmin')){await post('/api/logout',{});throw new Error(portal==='admin'?'This login belongs to Franchise Web App.':'Super Admin must use Admin portal.');}window.history.replaceState({},'', '/app');await onLogin();}catch(err){setError(err.message)}finally{setLoading(false)}}}><a href="/" className="login-logo-link" aria-label="MLM BILL SOFTWARE Home"><img className="login-logo" src="/mlm-bill-logo.png" alt="MLM BILL SOFTWARE"/></a><h1>{portal==='admin'?'SaaS Super Admin':'MLM BILL SOFTWARE'}</h1><p>{portal==='admin'?'Sign in to Admin Console':'Sign in with the login details provided by our team'}</p><label>Mobile Number<input type="tel" required inputMode="numeric" pattern="[6-9][0-9]{9}" minLength={10} maxLength={10} autoComplete="username" value={mobile} onChange={e=>setMobile(e.target.value.replace(/\D/g,'').slice(0,10))} placeholder="10-digit Indian mobile number"/></label><label>Password<div className="password-eye-field"><input type={showPassword?"text":"password"} required autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)}/><button type="button" aria-label={showPassword?"Hide password":"Show password"} aria-pressed={showPassword} className="password-eye" onClick={()=>setShowPassword(v=>!v)}>{showPassword?"Hide":"Show"}</button></div></label>{error&&<p className="saas-error">{error}</p>}<button className="saas-primary" disabled={loading}>{loading?'Signing in…':'Sign In'}</button><a href="/forgot-password">Forgot Password?</a><small>Accounts are created by our team. Need access? WhatsApp 8789703395.</small></form></main>}
function Workspace({user,onLogout}){
 const [loaded,setLoaded]=useState(null),[error,setError]=useState(''),[saving,setSaving]=useState(false);
 const revision=useRef(0),inFlight=useRef(false);
 const load=async()=>{const w=await request('/api/workspace');revision.current=w.revision;setLoaded(w.data)};
 useEffect(()=>{load().catch(e=>setError(e.message))},[]);
 const command=async(action,payload)=>{
   if(inFlight.current)throw new Error('An action is already being saved');
   inFlight.current=true;setSaving(true);
   try{
     const v=await post('/api/command',{revision:revision.current,operationId:crypto.randomUUID(),action,payload});
     revision.current=v.revision;setLoaded(v.data);return v;
   }catch(e){
     // Conflict means server already has a newer version. Reload its current state.
     if(e.message.includes('workspace')||e.message.includes('Conflict')){
       try{await load()}catch{setError('Connection failed. Please sign in again.')}
     }
     throw e;
   }finally{inFlight.current=false;setSaving(false)}
 };
 if(error)return <main className="saas-lock"><h2>Workspace needs attention</h2><p>{error}</p><button onClick={()=>location.reload()}>Reload Workspace</button><button onClick={onLogout}>Sign Out</button></main>;
 if(!loaded)return <main className="saas-lock"><h2>Opening your workspace…</h2></main>;
 return <><div className="mlm-brand-theme"><App initialDb={loaded} onSaveRecoveryEmail={async(email,password)=>{await post('/api/account/recovery-email',{email,password})}} onCommand={command} account={user} onLogout={onLogout} onChangePassword={async (oldPassword,newPassword)=>{await post('/api/account/change-password',{oldPassword,newPassword});await onLogout();}}/></div></>;
}

export default function FranchisePortal(){
 const [user,setUser]=useState(undefined);
 const refresh=async()=>{try{setUser(await request('/api/me'))}catch{setUser(null)}};
 useEffect(()=>{refresh()},[]);
 const logout=async()=>{try{await post('/api/logout',{})}finally{setUser(null)}};
 if(user===undefined)return <main className="saas-lock">Opening Franchise App…</main>;
 if(!user)return window.location.pathname==='/forgot-password'?<ForgotPassword/>:<Login onLogin={refresh} portal="franchise"/>;
 if(user && window.location.pathname==='/login')window.history.replaceState({},'', '/app');
 if(user.role==='superadmin')return <main className="saas-lock"><h2>Franchise access only</h2><p>Super Admin should use the separate Admin portal.</p><button onClick={logout}>Sign Out</button></main>;
 if(!user.licenseActive)return <main className="saas-lock"><h2>License not active</h2><p>Your license expires on {user.licenseUntil}. Contact SaaS Administrator to renew.</p><button onClick={logout}>Sign Out</button></main>;
 return <Workspace user={user} onLogout={logout}/>;
}
createRoot(document.getElementById('root')).render(window.location.pathname.startsWith('/invoice/')?<PublicInvoicePage/>:window.location.pathname==='/'?<LandingPage/>:<FranchisePortal/>);

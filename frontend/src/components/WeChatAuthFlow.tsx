import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeft,
  BadgeCheck,
  Briefcase,
  Building2,
  Check,
  ChevronRight,
  Eye,
  EyeOff,
  FileText,
  Globe2,
  Info,
  MessageSquare,
  RefreshCw,
  Search,
  Shield,
  ShieldCheck,
  Siren,
  UserCheck,
  X,
} from 'lucide-react';
import welcomeCuscoImg from '../assets/images/cusco_arco_welcome.jpg';
import { apiFetch, ApiError } from '../lib/api.ts';
import {
  formatWhatsAppNumber,
  findLanguageOption,
  WHATSAPP_COUNTRIES,
  WORLD_LANGUAGES,
} from '../lib/countries.ts';
import { useI18n } from '../lib/i18n.tsx';
import {
  formatPeruLookupError,
  isValidForeignDoc,
  isValidPeruvianDni,
  isValidPeruvianRuc,
  type PeruDocumentLookupResult,
} from '../lib/peruDocs.ts';
import {
  playArcadeMenuConfirm,
  playArcadeMenuWhoosh,
} from '../lib/notificationSounds.ts';
import type { UserAccount } from '../types.ts';

interface WeChatAuthFlowProps {
  initialLanguage?: string;
  onLanguageChange?: (lang: string) => void;
  onScreenChange?: (screen: AuthScreen) => void;
  onAuthenticated: (payload: { token: string; usuario: UserAccount }) => void;
  onSwitchOperationalView: (view: 'NEGOCIO' | 'CENTRAL_SOS' | 'ADMIN') => void;
}

type AuthScreen = 'WELCOME' | 'REGISTER' | 'VERIFY_WHATSAPP' | 'LOGIN';
type NationalityMode = 'PERUANO' | 'EXTRANJERO';

const AUTH_DRAFT_STORAGE_KEY = 'lachuspa_auth_flow_state_v1';

function authScreenToHash(screen: AuthScreen): string {
  if (screen === 'LOGIN') return '#/login';
  if (screen === 'REGISTER') return '#/registro';
  if (screen === 'VERIFY_WHATSAPP') return '#/verificar';
  return '#/welcome';
}

function hashToAuthScreen(rawHash: string): AuthScreen | null {
  const clean = rawHash.replace(/^#\/?/, '').trim().toLowerCase();
  if (clean === 'login' || clean === 'iniciar') return 'LOGIN';
  if (clean === 'registro' || clean === 'register') return 'REGISTER';
  if (clean === 'verificar' || clean === 'verify') return 'VERIFY_WHATSAPP';
  if (clean === 'welcome' || clean === 'bienvenida') return 'WELCOME';
  return null;
}

interface AuthFlowPersistedState {
  screen?: AuthScreen;
  language?: string;
  regNationality?: NationalityMode;
  regDocNumero?: string;
  regForeignName?: string;
  regPaisCodigo?: string;
  regPaisIso?: string;
  regWhatsappLocal?: string;
  loginNationality?: NationalityMode;
  loginDocNumero?: string;
  otpDocTipo?: 'DNI' | 'RUC' | 'EXTRANJERO';
  otpDocNumero?: string;
  otpWhatsappDisplay?: string;
}

function readPersistedAuthState(): AuthFlowPersistedState {
  try {
    if (typeof window === 'undefined') return {};
    const raw = window.sessionStorage.getItem(AUTH_DRAFT_STORAGE_KEY) || window.localStorage.getItem(AUTH_DRAFT_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as AuthFlowPersistedState;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export const WeChatAuthFlow: React.FC<WeChatAuthFlowProps> = ({
  initialLanguage = 'Español (Perú)',
  onLanguageChange,
  onScreenChange,
  onAuthenticated,
  onSwitchOperationalView,
}) => {
  const { t } = useI18n();
  const initialDraft = useMemo(() => readPersistedAuthState(), []);

  const [screen, setScreen] = useState<AuthScreen>(() => {
    if (typeof window !== 'undefined') {
      const fromHash = hashToAuthScreen(window.location.hash);
      if (fromHash) return fromHash;
    }
    const s = initialDraft.screen;
    return s === 'REGISTER' || s === 'VERIFY_WHATSAPP' || s === 'LOGIN' || s === 'WELCOME'
      ? s
      : 'WELCOME';
  });

  useEffect(() => {
    onScreenChange?.(screen);
  }, [screen, onScreenChange]);
  const [language, setLanguage] = useState<string>(
    () => initialDraft.language || initialLanguage
  );
  const [languageModalOpen, setLanguageModalOpen] = useState(false);
  const [languageSearch, setLanguageSearch] = useState('');
  const [pendingLanguage, setPendingLanguage] = useState<string>(
    () => initialDraft.language || initialLanguage
  );

  // Registro (Caso 1)
  const [regNationality, setRegNationality] = useState<NationalityMode>(
    () => initialDraft.regNationality || 'PERUANO'
  );
  const [regDocNumero, setRegDocNumero] = useState(() => initialDraft.regDocNumero || '');
  const [regReniecInfo, setRegReniecInfo] = useState<PeruDocumentLookupResult | null>(null);
  const [regDocLoading, setRegDocLoading] = useState(false);
  const [regDocError, setRegDocError] = useState<string | null>(null);
  const [regForeignName, setRegForeignName] = useState(() => initialDraft.regForeignName || '');
  const [regPaisCodigo, setRegPaisCodigo] = useState(() => initialDraft.regPaisCodigo || '+51');
  const [regPaisIso, setRegPaisIso] = useState(() => initialDraft.regPaisIso || 'PE');
  const [regWhatsappLocal, setRegWhatsappLocal] = useState(
    () => initialDraft.regWhatsappLocal || ''
  );
  const [regPassword, setRegPassword] = useState('');
  const [regShowPassword, setRegShowPassword] = useState(false);
  const [regTermsAccepted, setRegTermsAccepted] = useState(false);
  const [regLoading, setRegLoading] = useState(false);
  const [regError, setRegError] = useState<string | null>(null);

  // Selector de país modal
  const [countryModalOpen, setCountryModalOpen] = useState(false);
  const [countrySearch, setCountrySearch] = useState('');

  // Términos y privacidad modal
  const [legalModal, setLegalModal] = useState<'TERMS' | 'PRIVACY' | null>(null);

  // Verificación de seguridad (Info -> Puzle deslizante)
  const [securityModalStep, setSecurityModalStep] = useState<'NONE' | 'INFO' | 'PUZZLE'>('NONE');
  const [puzzleSlider, setPuzzleSlider] = useState(12);
  const [puzzleTarget] = useState(72);
  const [puzzleError, setPuzzleError] = useState<string | null>(null);

  // Paso de validación WhatsApp OTP
  const [otpDocTipo, setOtpDocTipo] = useState<'DNI' | 'RUC' | 'EXTRANJERO'>(
    () => initialDraft.otpDocTipo || 'DNI'
  );
  const [otpDocNumero, setOtpDocNumero] = useState(() => initialDraft.otpDocNumero || '');
  const [otpWhatsappDisplay, setOtpWhatsappDisplay] = useState(
    () => initialDraft.otpWhatsappDisplay || ''
  );
  const [otpCodeInput, setOtpCodeInput] = useState('');
  const [otpPreviewCode, setOtpPreviewCode] = useState<string | null>(null);
  const [otpLoading, setOtpLoading] = useState(false);
  const [otpError, setOtpError] = useState<string | null>(null);
  const [otpCooldown, setOtpCooldown] = useState(0);

  // Login (Caso 2)
  const [loginNationality, setLoginNationality] = useState<NationalityMode>(
    () => initialDraft.loginNationality || 'PERUANO'
  );
  const [loginDocNumero, setLoginDocNumero] = useState(() => initialDraft.loginDocNumero || '');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginShowPassword, setLoginShowPassword] = useState(false);
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [loginBanner, setLoginBanner] = useState<string | null>(null);

  // Persistir pantalla actual y datos no sensibles al refrescar la página
  useEffect(() => {
    try {
      const payload: AuthFlowPersistedState = {
        screen,
        language,
        regNationality,
        regDocNumero,
        regForeignName,
        regPaisCodigo,
        regPaisIso,
        regWhatsappLocal,
        loginNationality,
        loginDocNumero,
        otpDocTipo,
        otpDocNumero,
        otpWhatsappDisplay,
      };
      const serialized = JSON.stringify(payload);
      window.sessionStorage.setItem(AUTH_DRAFT_STORAGE_KEY, serialized);
      window.localStorage.setItem(AUTH_DRAFT_STORAGE_KEY, serialized);
    } catch {
      // ignore storage errors
    }
  }, [
    screen,
    language,
    regNationality,
    regDocNumero,
    regForeignName,
    regPaisCodigo,
    regPaisIso,
    regWhatsappLocal,
    loginNationality,
    loginDocNumero,
    otpDocTipo,
    otpDocNumero,
    otpWhatsappDisplay,
  ]);

  // Sincronizar URL hash y soportar botón Atrás/Adelante del navegador sin saltar a Welcome
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const expectedHash = authScreenToHash(screen);
    if (window.location.hash !== expectedHash) {
      window.location.hash = expectedHash;
    }
  }, [screen]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onHashChange = () => {
      const next = hashToAuthScreen(window.location.hash);
      if (next && next !== screen) {
        setScreen(next);
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, [screen]);

  useEffect(() => {
    if (otpCooldown <= 0) return;
    const t = window.setInterval(() => {
      setOtpCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(t);
  }, [otpCooldown]);

  const selectedCountry = useMemo(
    () =>
      WHATSAPP_COUNTRIES.find((c) => c.iso === regPaisIso && c.dialCode === regPaisCodigo) ||
      WHATSAPP_COUNTRIES.find((c) => c.dialCode === regPaisCodigo) ||
      WHATSAPP_COUNTRIES[0],
    [regPaisIso, regPaisCodigo]
  );

  const filteredCountries = useMemo(() => {
    const q = countrySearch.trim().toLowerCase();
    if (!q) return WHATSAPP_COUNTRIES;
    return WHATSAPP_COUNTRIES.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.dialCode.toLowerCase().includes(q) ||
        c.iso.toLowerCase().includes(q)
    );
  }, [countrySearch]);

  const filteredLanguages = useMemo(() => {
    const q = languageSearch.trim().toLowerCase();
    if (!q) return WORLD_LANGUAGES;
    return WORLD_LANGUAGES.filter(
      (l) =>
        l.name.toLowerCase().includes(q) ||
        l.label.toLowerCase().includes(q) ||
        l.countryName.toLowerCase().includes(q) ||
        l.dialCode.toLowerCase().includes(q) ||
        l.countryIso.toLowerCase().includes(q) ||
        l.id.toLowerCase().includes(q)
    );
  }, [languageSearch]);

  const detectedPeruDocType: 'DNI' | 'RUC' = useMemo(() => {
    const digits = regDocNumero.replace(/\D/g, '');
    return digits.length > 8 ? 'RUC' : 'DNI';
  }, [regDocNumero]);

  async function syncReniecSunat(rawNumber?: string) {
    const digits = (rawNumber ?? regDocNumero).replace(/\D/g, '');
    const tipo: 'DNI' | 'RUC' = digits.length === 11 ? 'RUC' : 'DNI';
    const localErr = formatPeruLookupError(tipo, digits);
    if (localErr) {
      setRegDocError(localErr);
      setRegReniecInfo(null);
      return null;
    }
    setRegDocLoading(true);
    setRegDocError(null);
    try {
      const res = await apiFetch<PeruDocumentLookupResult>(
        `/api/public/consulta-documento?tipo=${tipo}&numero=${encodeURIComponent(digits)}`
      );
      setRegReniecInfo(res);
      return res;
    } catch (err) {
      setRegReniecInfo(null);
      setRegDocError(formatPeruLookupError(err));
      return null;
    } finally {
      setRegDocLoading(false);
    }
  }

  // Sincronización automática con RENIEC/SUNAT al completar 8 (DNI) u 11 (RUC) dígitos
  useEffect(() => {
    if (screen !== 'REGISTER' || regNationality !== 'PERUANO') return;
    const digits = regDocNumero.replace(/\D/g, '');
    if (digits.length === 8 && isValidPeruvianDni(digits)) {
      if (regReniecInfo?.numero !== digits) {
        void syncReniecSunat(digits);
      }
    } else if (digits.length === 11 && isValidPeruvianRuc(digits)) {
      if (regReniecInfo?.numero !== digits) {
        void syncReniecSunat(digits);
      }
    } else if (regReniecInfo) {
      setRegReniecInfo(null);
    }
  }, [regDocNumero, regNationality, screen]);

  function validateRegisterBeforeSecurity(): boolean {
    setRegError(null);
    if (regNationality === 'PERUANO') {
      const digits = regDocNumero.replace(/\D/g, '');
      if (digits.length !== 8 && digits.length !== 11) {
        setRegError('Ingresa tu DNI (8 dígitos) o RUC (11 dígitos) para sincronizar con RENIEC / SUNAT.');
        return false;
      }
      const tipo: 'DNI' | 'RUC' = digits.length === 11 ? 'RUC' : 'DNI';
      const err = formatPeruLookupError(tipo, digits);
      if (err) {
        setRegError(err);
        return false;
      }
    } else {
      const cleanDoc = regDocNumero.trim().toUpperCase();
      if (!isValidForeignDoc(cleanDoc)) {
        setRegError('Ingresa un Pasaporte o Carné de Extranjería válido (6 a 20 caracteres).');
        return false;
      }
      if (regForeignName.trim().length < 3) {
        setRegError('Ingresa tu nombre completo tal como figura en tu Pasaporte o ID.');
        return false;
      }
    }

    const waDigits = regWhatsappLocal.replace(/\D/g, '');
    if (waDigits.length < 6) {
      setRegError(`Ingresa un número de WhatsApp válido de ${selectedCountry.name}.`);
      return false;
    }
    if (regPassword.length < 6) {
      setRegError('Crea una contraseña de al menos 6 caracteres.');
      return false;
    }
    if (!regTermsAccepted) {
      setRegError('Debes aceptar los Términos de servicio y Política de Privacidad para continuar.');
      return false;
    }
    return true;
  }

  function handleRegisterSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!validateRegisterBeforeSecurity()) return;
    setPuzzleSlider(12);
    setPuzzleError(null);
    setSecurityModalStep('INFO');
  }

  async function executeCompleteRegistration() {
    setRegLoading(true);
    setRegError(null);
    try {
      const tipo: 'DNI' | 'RUC' | 'EXTRANJERO' =
        regNationality === 'EXTRANJERO' ? 'EXTRANJERO' : detectedPeruDocType;
      const numero =
        tipo === 'EXTRANJERO'
          ? regDocNumero.trim().toUpperCase()
          : regDocNumero.replace(/\D/g, '');
      const whatsapp = formatWhatsAppNumber(regPaisCodigo, regWhatsappLocal);

      const res = await apiFetch<{
        ok: boolean;
        requires_whatsapp_verification: boolean;
        preview_otp_code?: string;
        usuario: UserAccount;
      }>('/api/public/usuarios/registro', {
        method: 'POST',
        body: {
          documento_tipo: tipo,
          documento_numero: numero,
          nombre:
            tipo === 'EXTRANJERO'
              ? regForeignName.trim()
              : regReniecInfo?.nombre_completo || undefined,
          pais_codigo: regPaisCodigo,
          pais_nombre: selectedCountry.name,
          whatsapp,
          password: regPassword,
          acepto_terminos: true,
          idioma: language === 'Automático' ? 'Español' : language,
        },
      });

      setSecurityModalStep('NONE');
      setOtpDocTipo(tipo);
      setOtpDocNumero(numero);
      setOtpWhatsappDisplay(whatsapp);
      setOtpCodeInput('');
      setOtpPreviewCode(res.preview_otp_code || null);
      setOtpError(null);
      setOtpCooldown(60);
      setScreen('VERIFY_WHATSAPP');
    } catch (err) {
      setSecurityModalStep('NONE');
      setRegError(err instanceof Error ? err.message : 'No se pudo completar el registro.');
    } finally {
      setRegLoading(false);
    }
  }

  function handlePuzzleRelease(value: number) {
    if (Math.abs(value - puzzleTarget) <= 7) {
      setPuzzleError(null);
      void executeCompleteRegistration();
    } else {
      setPuzzleError('Alinea la pieza del puzle sobre el recuadro punteado para verificar.');
    }
  }

  async function handleResendOtp() {
    if (otpCooldown > 0 || otpLoading) return;
    setOtpLoading(true);
    setOtpError(null);
    try {
      const res = await apiFetch<{
        ok: boolean;
        whatsapp_masked?: string;
        preview_otp_code?: string;
      }>('/api/public/usuarios/reenviar-codigo', {
        method: 'POST',
        body: {
          documento_tipo: otpDocTipo,
          documento_numero: otpDocNumero,
        },
      });
      if (res.preview_otp_code) {
        setOtpPreviewCode(res.preview_otp_code);
      }
      setOtpCooldown(60);
    } catch (err) {
      setOtpError(err instanceof Error ? err.message : 'No se pudo reenviar el código.');
    } finally {
      setOtpLoading(false);
    }
  }

  async function handleVerifyOtpSubmit(e: React.FormEvent) {
    e.preventDefault();
    setOtpError(null);
    const cleanCode = otpCodeInput.replace(/\D/g, '');
    if (cleanCode.length !== 6) {
      setOtpError('Ingresa el código de 6 dígitos enviado a tu WhatsApp.');
      return;
    }
    setOtpLoading(true);
    try {
      await apiFetch<{ ok: boolean; verified: boolean; message?: string }>(
        '/api/public/usuarios/verificar-whatsapp',
        {
          method: 'POST',
          body: {
            documento_tipo: otpDocTipo,
            documento_numero: otpDocNumero,
            codigo: cleanCode,
          },
        }
      );

      setLoginNationality(otpDocTipo === 'EXTRANJERO' ? 'EXTRANJERO' : 'PERUANO');
      setLoginDocNumero(otpDocNumero);
      setLoginPassword('');
      setLoginError(null);
      setLoginBanner(
        'WhatsApp validado correctamente. Ahora inicia sesión con tu documento y contraseña.'
      );
      setScreen('LOGIN');
    } catch (err) {
      setOtpError(err instanceof Error ? err.message : 'Código de validación incorrecto.');
    } finally {
      setOtpLoading(false);
    }
  }

  async function handleLoginSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoginError(null);
    setLoginBanner(null);

    const rawNum = loginDocNumero.trim();
    const tipo: 'DNI' | 'RUC' | 'EXTRANJERO' =
      loginNationality === 'EXTRANJERO'
        ? 'EXTRANJERO'
        : rawNum.replace(/\D/g, '').length === 11
        ? 'RUC'
        : 'DNI';
    const numero = tipo === 'EXTRANJERO' ? rawNum.toUpperCase() : rawNum.replace(/\D/g, '');

    if (tipo === 'DNI' && !isValidPeruvianDni(numero)) {
      setLoginError('Ingresa un DNI válido de 8 dígitos.');
      return;
    }
    if (tipo === 'RUC' && !isValidPeruvianRuc(numero)) {
      setLoginError('Ingresa un RUC válido de 11 dígitos.');
      return;
    }
    if (tipo === 'EXTRANJERO' && !isValidForeignDoc(numero)) {
      setLoginError('Ingresa tu Pasaporte o ID de Extranjero (6 a 20 caracteres).');
      return;
    }
    if (!loginPassword) {
      setLoginError('Ingresa tu contraseña.');
      return;
    }

    setLoginLoading(true);
    try {
      const res = await apiFetch<{ token: string; usuario: UserAccount }>(
        '/api/public/usuarios/login',
        {
          method: 'POST',
          body: {
            documento_tipo: tipo,
            documento_numero: numero,
            password: loginPassword,
          },
        }
      );
      onAuthenticated(res);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error al iniciar sesión.';
      if ((err instanceof ApiError && err.status === 403) || /no ha validado el c[óo]digo/i.test(msg)) {
        setOtpDocTipo(tipo);
        setOtpDocNumero(numero);
        setOtpWhatsappDisplay('WhatsApp registrado');
        setOtpError('Tu cuenta aún requiere validar el código de WhatsApp. Solicita un reenvío si no lo tienes.');
        setScreen('VERIFY_WHATSAPP');
        return;
      }
      setLoginError(msg);
    } finally {
      setLoginLoading(false);
    }
  }

  return (
    <div
      className={`min-h-[100dvh] w-full max-w-full flex flex-col relative overflow-x-hidden ${
        screen === 'WELCOME'
          ? 'bg-transparent text-[#F5F2E9] pointer-events-none'
          : 'bg-[#F5F2EA] text-[#041E42] pointer-events-auto'
      }`}
    >
      {/* Escenario 3D vivo Cusco Dorado estilo La Chuspa Videojuego */}
      {screen === 'WELCOME' ? (
        <div className="relative flex-1 flex flex-col justify-between min-h-screen pointer-events-none">
          <div
            className="absolute inset-0 pointer-events-none"
            style={{
              background:
                'linear-gradient(180deg, rgba(4,30,66,0.52) 0%, rgba(4,30,66,0.06) 34%, rgba(8,14,10,0.22) 64%, rgba(8,14,10,0.86) 100%)',
            }}
          />

          {/* Top Bar: Marca + Selector de Idioma */}
          <header className="relative z-10 max-w-6xl w-full mx-auto px-4 sm:px-5 pt-4 sm:pt-5 flex items-center justify-between pointer-events-none">
            <div className="pointer-events-auto flex items-center gap-2.5 game3d-card bg-[#041E42]/96 border-2 border-[#F6C700]/85 px-3.5 py-1.5 rounded-2xl">
              <span className="w-8 h-8 rounded-full bg-[#0E150F] border border-[#F6C700]/85 flex items-center justify-center shadow-lg">
                <svg viewBox="0 0 32 32" className="w-4 h-4" aria-hidden="true">
                  <circle cx="16" cy="16" r="8" fill="none" stroke="#F6C700" strokeWidth="1.8" />
                  <circle cx="16" cy="16" r="4" fill="#F6C700" />
                  <path
                    d="M16 2v4M16 26v4M2 16h4M26 16h4"
                    stroke="#F6C700"
                    strokeWidth="2"
                    strokeLinecap="round"
                  />
                </svg>
              </span>
              <span className="font-display text-xl sm:text-2xl font-bold tracking-tight">
                <span className="text-[#F6C700]">La</span> <span className="text-white">Chuspa</span>
              </span>
            </div>

            <button
              type="button"
              onClick={() => {
                setPendingLanguage(language);
                setLanguageSearch('');
                setLanguageModalOpen(true);
              }}
              className="pointer-events-auto game3d-tile min-h-[42px] px-3.5 rounded-xl bg-[#041E42]/96 hover:bg-[#0A2B5C] border-2 border-[#F6C700]/70 text-xs font-extrabold text-white flex items-center gap-1.5 transition-colors max-w-[175px]"
            >
              <Globe2 className="w-4 h-4 text-[#F6C700] shrink-0" />
              <span className="truncate">{language === 'Automático' ? t.langButtonFallback : language}</span>
            </button>
          </header>

          {/* Centro / Pie Hero adaptable a Desktop 1440px y Móvil */}
          <main className="relative z-10 max-w-6xl w-full mx-auto px-4 sm:px-5 pb-6 pt-8 lg:pb-14 flex flex-col lg:flex-row lg:items-end justify-between gap-6 sm:gap-10 pointer-events-none">
            <motion.div
              initial={{ opacity: 0, x: -40, skewX: -3 }}
              animate={{ opacity: 1, x: 0, skewX: 0 }}
              transition={{ type: 'spring', stiffness: 250, damping: 24 }}
              className="max-w-xl space-y-2.5 pointer-events-auto game3d-card bg-[#041E42]/94 border-2 border-[#F6C700]/75 p-4 sm:p-6 rounded-3xl"
            >
              <p className="text-[11px] sm:text-xs uppercase tracking-[0.2em] text-[#F6C700] font-extrabold">
                {t.authSuperAppTag}
              </p>
              <h1 className="font-display text-3xl sm:text-5xl font-bold leading-[1.08] text-white">
                {t.authHeroTitle}
              </h1>
              <p className="text-sm sm:text-base text-[#FAF7F0] leading-relaxed max-w-lg">
                {t.authHeroSubtitle}
              </p>
            </motion.div>

            {/* Tarjeta de botones Iniciar / Registrarse */}
            <motion.div
              initial={{ opacity: 0, x: 40, skewX: 3 }}
              animate={{ opacity: 1, x: 0, skewX: 0 }}
              transition={{ type: 'spring', stiffness: 250, damping: 24, delay: 0.06 }}
              className="w-full max-w-md space-y-3.5 pointer-events-auto"
            >
              <div className="grid grid-cols-2 gap-3.5">
                <button
                  type="button"
                  onClick={() => {
                    playArcadeMenuConfirm();
                    setLoginError(null);
                    setLoginBanner(null);
                    setScreen('LOGIN');
                  }}
                  className="game3d-tile game3d-rarity-gold min-h-[54px] rounded-2xl bg-[#F6C700] hover:bg-[#FFD426] text-[#041E42] text-base font-black border-2 border-[#B47D00] transition-colors sf-arcade-btn"
                >
                  {t.authBtnLogin}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    playArcadeMenuConfirm();
                    setRegError(null);
                    setScreen('REGISTER');
                  }}
                  className="game3d-tile min-h-[54px] rounded-2xl bg-[#041E42]/96 hover:bg-[#0A2B5C] text-white text-base font-extrabold border-2 border-[#F6C700]/75 transition-colors sf-arcade-btn"
                >
                  {t.authBtnRegister}
                </button>
              </div>

              {/* Accesos operativos directos (Negocios / Taxis, Emergencias, Admin) */}
              <div className="game3d-card rounded-2xl bg-[#041E42]/96 border-2 border-[#C8AE5E]/75 grid grid-cols-3 divide-x divide-[#C8AE5E]/25">
                <button
                  type="button"
                  onClick={() => {
                    playArcadeMenuWhoosh();
                    onSwitchOperationalView('NEGOCIO');
                  }}
                  className="min-h-[54px] px-2 py-2 flex flex-col items-center justify-center gap-1 text-[11px] font-extrabold text-[#FAF7F0] hover:text-[#F6C700] transition-colors sf-arcade-btn"
                >
                  <Briefcase className="w-4 h-4 text-[#93C5FD]" />
                  <span>{t.authOpBusiness}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    playArcadeMenuWhoosh();
                    onSwitchOperationalView('CENTRAL_SOS');
                  }}
                  className="min-h-[54px] px-2 py-2 flex flex-col items-center justify-center gap-1 text-[11px] font-extrabold text-[#FDA4AF] hover:text-rose-200 transition-colors sf-arcade-btn"
                >
                  <Siren className="w-4 h-4 text-[#FB7185]" />
                  <span>{t.authOpSos}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    playArcadeMenuWhoosh();
                    onSwitchOperationalView('ADMIN');
                  }}
                  className="min-h-[54px] px-2 py-2 flex flex-col items-center justify-center gap-1 text-[11px] font-extrabold text-[#FAF7F0] hover:text-[#F6C700] transition-colors sf-arcade-btn"
                >
                  <Shield className="w-4 h-4 text-[#F6C700]" />
                  <span>{t.authOpAdmin}</span>
                </button>
              </div>
            </motion.div>
          </main>
        </div>
      ) : (
        /* Pantallas enmarcadas a toda pantalla (Registro, Verificar WhatsApp, Iniciar sesión) */
        <div className="min-h-[100dvh] w-full max-w-full bg-[#FAF7F0] text-[#041E42] flex flex-col overflow-x-hidden">
          {/* Header minimalista Luxury Andino a ancho completo */}
          <header className="h-14 w-full bg-[#041E42] text-white border-b border-[#C8AE5E]/25 px-4 sm:px-6 flex items-center justify-between sticky top-0 z-20 shrink-0">
            <button
              type="button"
              onClick={() => {
                playArcadeMenuWhoosh();
                if (screen === 'VERIFY_WHATSAPP') {
                  setScreen('REGISTER');
                } else {
                  setScreen('WELCOME');
                }
              }}
              aria-label={t.back}
              className="min-h-[44px] min-w-[44px] -ml-2 flex items-center justify-center text-white rounded-xl hover:bg-white/10 sf-arcade-btn"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <span className="text-sm font-bold text-[#F6C700] truncate px-2">
              {screen === 'REGISTER'
                ? t.authTitleRegister
                : screen === 'VERIFY_WHATSAPP'
                ? t.authTitleVerify
                : t.authTitleLogin}
            </span>
            <button
              type="button"
              onClick={() => {
                setPendingLanguage(language);
                setLanguageSearch('');
                setLanguageModalOpen(true);
              }}
              className="min-h-[40px] px-2.5 rounded-xl border border-white/20 bg-white/10 text-xs font-semibold text-white flex items-center gap-1.5 shrink-0 max-w-[140px]"
            >
              <Globe2 className="w-3.5 h-3.5 text-[#F6C700] shrink-0" />
              <span className="truncate">{language === 'Automático' ? t.langButtonFallback : language}</span>
            </button>
          </header>

          {/* Contenedor enmarcado a toda la pantalla en móvil y 2 columnas completas sin márgenes vacíos en escritorio */}
          <div className="flex-1 w-full flex flex-col">
            <div className="flex-1 w-full grid grid-cols-1 lg:grid-cols-12 items-stretch bg-[#FAF7F0] overflow-hidden">
              {/* Panel informativo lateral a altura completa en Desktop */}
              <aside className="hidden lg:flex lg:col-span-5 relative bg-[#041E42] text-white p-10 flex-col justify-between">
                <img
                  src={welcomeCuscoImg}
                  alt="Cusco La Chuspa"
                  className="absolute inset-0 w-full h-full object-cover opacity-30"
                />
                <div className="relative z-10 space-y-3">
                  <span className="font-display text-3xl font-bold text-[#F6C700]">La Chuspa</span>
                  <h2 className="font-display text-4xl font-bold leading-snug text-white">
                    {screen === 'REGISTER'
                      ? t.authAsideRegisterTitle
                      : screen === 'VERIFY_WHATSAPP'
                      ? t.authAsideVerifyTitle
                      : t.authAsideLoginTitle}
                  </h2>
                  <p className="text-sm text-[#E6E0D0] leading-relaxed max-w-md">
                    {t.authAsideSubtitle}
                  </p>
                </div>

                <div className="relative z-10 space-y-3 text-xs text-[#E6E0D0] border-t border-[#C8AE5E]/25 pt-5">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-[#16A34A] shrink-0" />
                    <span>{t.authRulePeru}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Globe2 className="w-4 h-4 text-[#F6C700] shrink-0" />
                    <span>{t.authRuleForeign}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <MessageSquare className="w-4 h-4 text-[#93C5FD] shrink-0" />
                    <span>{t.authRuleOtp}</span>
                  </div>
                </div>
              </aside>

              {/* Área principal del formulario enmarcado ocupando todo el ancho y alto disponible */}
              <section className="lg:col-span-7 min-w-0 w-full bg-[#FAF7F0] flex flex-col justify-between p-4 sm:p-8 lg:p-12 overflow-hidden">
                <AnimatePresence mode="wait">
                {/* ==================== CASO 1: REGISTRARSE ==================== */}
                {screen === 'REGISTER' && (
                  <motion.form
                    key="auth-register"
                    initial={{ opacity: 0, x: 42, skewX: -2 }}
                    animate={{ opacity: 1, x: 0, skewX: 0 }}
                    exit={{ opacity: 0, x: -42, skewX: 2 }}
                    transition={{ type: 'spring', stiffness: 280, damping: 26 }}
                    onSubmit={handleRegisterSubmit}
                    className="flex-1 flex flex-col justify-between gap-5 min-w-0 w-full max-w-xl mx-auto"
                  >
                    <div className="space-y-5 min-w-0 w-full">
                      <div className="text-center space-y-1">
                        <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#041E42]">
                          {t.authRegHeading}
                        </h1>
                        <p className="text-xs sm:text-sm text-[#4F5B69]">
                          {t.authRegSubheading}
                        </p>
                      </div>

                      {/* Selector Peruano vs Extranjero */}
                      <div className="grid grid-cols-2 gap-2 p-1 rounded-2xl bg-[#EFE9DA] border border-[#E2D9C6]">
                        <button
                          type="button"
                          onClick={() => {
                            setRegNationality('PERUANO');
                            setRegDocNumero('');
                            setRegReniecInfo(null);
                            setRegDocError(null);
                            setRegError(null);
                          }}
                          className={`min-h-[44px] px-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors ${
                            regNationality === 'PERUANO'
                              ? 'bg-white text-[#041E42] shadow-xs'
                              : 'text-[#4F5B69]'
                          }`}
                        >
                          <UserCheck className="w-4 h-4 shrink-0" />
                          <span className="truncate">{t.authNatPeruvian}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setRegNationality('EXTRANJERO');
                            setRegDocNumero('');
                            setRegReniecInfo(null);
                            setRegDocError(null);
                            setRegError(null);
                          }}
                          className={`min-h-[44px] px-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors ${
                            regNationality === 'EXTRANJERO'
                              ? 'bg-white text-[#041E42] shadow-xs'
                              : 'text-[#4F5B69]'
                          }`}
                        >
                          <Globe2 className="w-4 h-4 shrink-0" />
                          <span className="truncate">{t.authNatForeign}</span>
                        </button>
                      </div>

                      {/* Campos estilo filas limpias sin desborde horizontal */}
                      <div className="rounded-2xl border border-[#E2D9C6] bg-white px-4 divide-y divide-[#EFE9DA] min-w-0 w-full">
                        {regNationality === 'PERUANO' ? (
                          <div className="py-3 space-y-2.5 min-w-0 w-full">
                            <div className="flex items-center gap-2 sm:gap-3 min-w-0 w-full">
                              <label className="w-20 sm:w-28 text-xs sm:text-sm font-semibold text-[#041E42] shrink-0">
                                {t.authLabelDniRuc}
                              </label>
                              <input
                                type="text"
                                inputMode="numeric"
                                maxLength={11}
                                required
                                value={regDocNumero}
                                onChange={(e) => {
                                  setRegDocNumero(e.target.value.replace(/\D/g, ''));
                                  setRegError(null);
                                  setRegDocError(null);
                                }}
                                placeholder={t.authPlaceholderDniRuc}
                                className="flex-1 min-w-0 w-full min-h-[44px] bg-transparent text-sm font-mono-tabular font-semibold text-[#041E42] placeholder:text-[#7B8694] focus:outline-none"
                              />
                              <button
                                type="button"
                                onClick={() => void syncReniecSunat()}
                                disabled={regDocLoading}
                                className="min-h-[38px] px-2.5 sm:px-3 rounded-lg bg-[#041E42] text-[#F6C700] text-xs font-bold flex items-center gap-1 shrink-0 disabled:opacity-60"
                              >
                                <RefreshCw className={`w-3.5 h-3.5 ${regDocLoading ? 'animate-spin' : ''}`} />
                                <span>{detectedPeruDocType === 'RUC' ? 'SUNAT' : 'RENIEC'}</span>
                              </button>
                            </div>
                            {regReniecInfo && (
                              <div className="w-full min-w-0 overflow-hidden rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 flex items-start gap-2 text-xs text-emerald-900">
                                <BadgeCheck className="w-4 h-4 text-[#16A34A] shrink-0 mt-0.5" />
                                <div className="min-w-0 flex-1">
                                  <p className="font-bold break-words">{regReniecInfo.nombre_completo}</p>
                                  <p className="text-[11px] opacity-85 break-words">
                                    Sincronizado con {regReniecInfo.fuente || regReniecInfo.source}
                                    {regReniecInfo.direccion ? ` · ${regReniecInfo.direccion}` : ''}
                                  </p>
                                </div>
                              </div>
                            )}
                            {regDocError && (
                              <p className="text-xs text-rose-600 font-medium break-words">{regDocError}</p>
                            )}
                          </div>
                        ) : (
                          <>
                            <div className="py-3 flex items-center gap-2 sm:gap-3 min-w-0 w-full">
                              <label className="w-20 sm:w-28 text-xs sm:text-sm font-semibold text-[#041E42] shrink-0">
                                {t.authLabelPassport}
                              </label>
                              <input
                                type="text"
                                maxLength={20}
                                required
                                value={regDocNumero}
                                onChange={(e) => {
                                  setRegDocNumero(e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, ''));
                                  setRegError(null);
                                }}
                                placeholder={t.authPlaceholderPassport}
                                className="flex-1 min-w-0 w-full min-h-[44px] bg-transparent text-sm font-mono-tabular font-semibold text-[#041E42] placeholder:text-[#7B8694] focus:outline-none"
                              />
                            </div>
                            <div className="py-3 flex items-center gap-2 sm:gap-3 min-w-0 w-full">
                              <label className="w-20 sm:w-28 text-xs sm:text-sm font-semibold text-[#041E42] shrink-0">
                                {t.authLabelFullName}
                              </label>
                              <input
                                type="text"
                                required
                                value={regForeignName}
                                onChange={(e) => {
                                  setRegForeignName(e.target.value);
                                  setRegError(null);
                                }}
                                placeholder={t.authPlaceholderName}
                                className="flex-1 min-w-0 w-full min-h-[44px] bg-transparent text-sm text-[#041E42] placeholder:text-[#7B8694] focus:outline-none"
                              />
                            </div>
                          </>
                        )}

                        {/* País / Región */}
                        <div className="py-3 flex items-center gap-2 sm:gap-3 min-w-0 w-full">
                          <label className="w-20 sm:w-28 text-xs sm:text-sm font-semibold text-[#041E42] shrink-0">
                            {t.authLabelCountryCode}
                          </label>
                          <button
                            type="button"
                            onClick={() => {
                              setCountrySearch('');
                              setCountryModalOpen(true);
                            }}
                            className="flex-1 min-w-0 min-h-[44px] flex items-center justify-between gap-2 text-left text-sm font-medium text-[#041E42]"
                          >
                            <span className="truncate">
                              {selectedCountry.flag} {selectedCountry.name} ({selectedCountry.dialCode})
                            </span>
                            <ChevronRight className="w-4 h-4 text-[#7B8694] shrink-0" />
                          </button>
                        </div>

                        {/* WhatsApp */}
                        <div className="py-3 flex items-center gap-2 sm:gap-3 min-w-0 w-full">
                          <label className="w-20 sm:w-28 text-xs sm:text-sm font-semibold text-[#041E42] shrink-0">
                            {t.authLabelWhatsapp}
                          </label>
                          <span className="text-sm font-mono-tabular font-semibold text-[#4F5B69] shrink-0">
                            {selectedCountry.dialCode}
                          </span>
                          <input
                            type="tel"
                            inputMode="tel"
                            required
                            value={regWhatsappLocal}
                            onChange={(e) => {
                              setRegWhatsappLocal(e.target.value.replace(/[^0-9\s-]/g, ''));
                              setRegError(null);
                            }}
                            placeholder={`Ej: ${selectedCountry.sample}`}
                            className="flex-1 min-w-0 w-full min-h-[44px] bg-transparent text-sm font-mono-tabular font-semibold text-[#041E42] placeholder:text-[#7B8694] focus:outline-none"
                          />
                        </div>

                        {/* Contraseña */}
                        <div className="py-3 flex items-center gap-2 sm:gap-3 min-w-0 w-full">
                          <label className="w-20 sm:w-28 text-xs sm:text-sm font-semibold text-[#041E42] shrink-0">
                            {t.authLabelPassword}
                          </label>
                          <input
                            type={regShowPassword ? 'text' : 'password'}
                            required
                            minLength={6}
                            value={regPassword}
                            onChange={(e) => {
                              setRegPassword(e.target.value);
                              setRegError(null);
                            }}
                            placeholder={t.authPlaceholderPassword}
                            className="flex-1 min-w-0 w-full min-h-[44px] bg-transparent text-sm text-[#041E42] placeholder:text-[#7B8694] focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => setRegShowPassword((v) => !v)}
                            aria-label={regShowPassword ? 'Ocultar contraseña' : 'Ver contraseña'}
                            className="min-h-[40px] min-w-[40px] flex items-center justify-center text-[#4F5B69] shrink-0"
                          >
                            {regShowPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                          </button>
                        </div>
                      </div>
                    </div>

                    <div className="space-y-4 pt-2">
                        {/* Aceptación de Términos */}
                      <label className="flex items-start gap-2.5 text-xs text-[#4F5B69] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={regTermsAccepted}
                          onChange={(e) => {
                            setRegTermsAccepted(e.target.checked);
                            setRegError(null);
                          }}
                          className="mt-0.5 w-4 h-4 rounded accent-[#A6904B] shrink-0"
                        />
                        <span>
                          {t.authTermsPrefix}{' '}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.preventDefault();
                              setLegalModal('TERMS');
                            }}
                            className="text-[#041E42] font-semibold underline"
                          >
                            {t.authTermsLink}
                          </button>{' '}
                          {t.authPrivacyAnd}{' '}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.preventDefault();
                              setLegalModal('PRIVACY');
                            }}
                            className="text-[#041E42] font-semibold underline"
                          >
                            {t.authPrivacyLink}
                          </button>{' '}
                          {t.authTermsSuffix}
                        </span>
                      </label>

                      {regError && (
                        <div className="rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700 font-medium break-words">
                          {regError}
                        </div>
                      )}

                      <button
                        type="submit"
                        disabled={regLoading}
                        className="w-full min-h-[52px] rounded-2xl bg-[#F6C700] hover:bg-[#E4B800] text-[#041E42] text-sm font-extrabold shadow-sm border border-[#D9B000] transition-colors disabled:opacity-60 chuspa-tactile-btn"
                      >
                        {regLoading ? t.authSendingOtp : t.authAcceptContinue}
                      </button>

                      <div className="text-center text-xs text-[#4F5B69]">
                        {t.authAlreadyHaveAccount}{' '}
                        <button
                          type="button"
                          onClick={() => {
                            setLoginError(null);
                            setScreen('LOGIN');
                          }}
                          className="text-[#041E42] font-bold underline"
                        >
                          {t.authSignInLink}
                        </button>
                      </div>
                    </div>
                  </motion.form>
                )}

                {/* ==================== VALIDAR CÓDIGO WHATSAPP ==================== */}
                {screen === 'VERIFY_WHATSAPP' && (
                  <motion.form
                    key="auth-verify"
                    initial={{ opacity: 0, x: 42, skewX: -2 }}
                    animate={{ opacity: 1, x: 0, skewX: 0 }}
                    exit={{ opacity: 0, x: -42, skewX: 2 }}
                    transition={{ type: 'spring', stiffness: 280, damping: 26 }}
                    onSubmit={handleVerifyOtpSubmit}
                    className="flex-1 flex flex-col justify-between gap-5 min-w-0 w-full max-w-xl mx-auto"
                  >
                    <div className="space-y-5 min-w-0 w-full">
                      <div className="text-center space-y-1.5">
                        <div className="w-12 h-12 rounded-2xl bg-[#16A34A]/12 text-[#16A34A] mx-auto flex items-center justify-center">
                          <MessageSquare className="w-6 h-6" />
                        </div>
                        <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#041E42]">
                          {t.authVerifyTitle}
                        </h1>
                        <p className="text-xs sm:text-sm text-[#4F5B69]">
                          {t.authVerifyDesc}
                        </p>
                      </div>

                      <div className="rounded-2xl border border-[#E2D9C6] bg-white px-4 divide-y divide-[#EFE9DA] min-w-0 w-full">
                        <div className="py-3 flex items-center gap-2 sm:gap-3 min-w-0 w-full">
                          <span className="w-22 sm:w-28 text-xs sm:text-sm font-semibold text-[#041E42] shrink-0">
                            {t.authLabelDocument}
                          </span>
                          <span className="text-sm font-mono-tabular text-[#4F5B69] truncate">
                            {otpDocTipo} · {otpDocNumero}
                          </span>
                        </div>
                        <div className="py-3 flex items-center gap-2 sm:gap-3 min-w-0 w-full">
                          <span className="w-22 sm:w-28 text-xs sm:text-sm font-semibold text-[#041E42] shrink-0">
                            {t.authLabelWhatsapp}
                          </span>
                          <span className="text-sm font-mono-tabular text-[#4F5B69] truncate">
                            {otpWhatsappDisplay}
                          </span>
                        </div>
                        <div className="py-3 flex items-center gap-2 sm:gap-3 min-w-0 w-full">
                          <label className="w-22 sm:w-28 text-xs sm:text-sm font-semibold text-[#041E42] shrink-0">
                            {t.authLabelCode}
                          </label>
                          <input
                            type="text"
                            inputMode="numeric"
                            maxLength={6}
                            required
                            autoFocus
                            value={otpCodeInput}
                            onChange={(e) => {
                              setOtpCodeInput(e.target.value.replace(/\D/g, ''));
                              setOtpError(null);
                            }}
                            placeholder={t.authPlaceholderOtp}
                            className="flex-1 min-w-0 w-full min-h-[44px] bg-transparent text-base font-mono-tabular font-bold tracking-[0.2em] text-[#041E42] focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={handleResendOtp}
                            disabled={otpCooldown > 0 || otpLoading}
                            className="min-h-[38px] px-2.5 sm:px-3 rounded-lg bg-[#EFE9DA] text-xs font-semibold text-[#041E42] shrink-0 disabled:opacity-50"
                          >
                            {otpCooldown > 0 ? `Reenviar (${otpCooldown}s)` : t.authResend}
                          </button>
                        </div>
                      </div>

                      {otpPreviewCode && (
                        <div className="rounded-xl border border-[#C8AE5E]/50 bg-[#FFFDF2] px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs text-[#041E42]">
                          <span>
                            Código enviado al buzón WhatsApp de prueba:{' '}
                            <strong className="font-mono-tabular text-sm">{otpPreviewCode}</strong>
                          </span>
                          <button
                            type="button"
                            onClick={() => setOtpCodeInput(otpPreviewCode)}
                            className="px-2.5 py-1 rounded-lg bg-[#F6C700]/75 font-bold text-[11px] shrink-0"
                          >
                            Autocompletar
                          </button>
                        </div>
                      )}

                      {otpError && (
                        <div className="rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700 font-medium">
                          {otpError}
                        </div>
                      )}
                    </div>

                    <button
                      type="submit"
                      disabled={otpLoading}
                      className="w-full min-h-[52px] rounded-2xl bg-[#041E42] hover:bg-[#0A2B5C] text-[#F6C700] text-sm font-bold shadow-sm transition-colors disabled:opacity-60 chuspa-tactile-btn"
                    >
                      {otpLoading ? t.authValidatingOtp : t.authVerifySubmit}
                    </button>
                  </motion.form>
                )}

                {/* ==================== CASO 2: INICIAR SESIÓN (ENMARCADO A TODA PANTALLA) ==================== */}
                {screen === 'LOGIN' && (
                  <motion.form
                    key="auth-login"
                    initial={{ opacity: 0, x: 42, skewX: -2 }}
                    animate={{ opacity: 1, x: 0, skewX: 0 }}
                    exit={{ opacity: 0, x: -42, skewX: 2 }}
                    transition={{ type: 'spring', stiffness: 280, damping: 26 }}
                    onSubmit={handleLoginSubmit}
                    className="flex-1 flex flex-col justify-between gap-6 min-w-0 w-full max-w-xl mx-auto"
                  >
                    <div className="space-y-5 min-w-0 w-full">
                      <div className="text-center space-y-1.5 pt-2">
                        <p className="text-[11px] uppercase tracking-[0.16em] font-bold text-[#8C7330]">
                          {t.authLoginTag}
                        </p>
                        <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#041E42]">
                          {t.authLoginHeading}
                        </h1>
                        <p className="text-xs sm:text-sm text-[#4F5B69]">
                          {t.authLoginSubheading}
                        </p>
                      </div>

                      {loginBanner && (
                        <div className="rounded-xl border border-emerald-300 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-800 font-semibold flex items-center gap-2">
                          <BadgeCheck className="w-4 h-4 text-[#16A34A] shrink-0" />
                          <span>{loginBanner}</span>
                        </div>
                      )}

                      <div className="grid grid-cols-2 gap-2 p-1 rounded-2xl bg-[#EFE9DA] border border-[#E2D9C6]">
                        <button
                          type="button"
                          onClick={() => {
                            setLoginNationality('PERUANO');
                            setLoginDocNumero('');
                            setLoginError(null);
                          }}
                          className={`min-h-[44px] px-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors ${
                            loginNationality === 'PERUANO'
                              ? 'bg-white text-[#041E42] shadow-xs'
                              : 'text-[#4F5B69]'
                          }`}
                        >
                          <UserCheck className="w-4 h-4 shrink-0" />
                          <span className="truncate">{t.authNatPeruvian}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setLoginNationality('EXTRANJERO');
                            setLoginDocNumero('');
                            setLoginError(null);
                          }}
                          className={`min-h-[44px] px-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors ${
                            loginNationality === 'EXTRANJERO'
                              ? 'bg-white text-[#041E42] shadow-xs'
                              : 'text-[#4F5B69]'
                          }`}
                        >
                          <Globe2 className="w-4 h-4 shrink-0" />
                          <span className="truncate">{t.authNatForeign}</span>
                        </button>
                      </div>

                      <div className="rounded-2xl border border-[#E2D9C6] bg-white px-3.5 sm:px-4 divide-y divide-[#EFE9DA] min-w-0 w-full overflow-hidden">
                        <div className="py-3.5 flex items-center gap-2 sm:gap-3 min-w-0 w-full">
                          <label className="w-24 sm:w-28 text-xs sm:text-sm font-semibold text-[#041E42] shrink-0">
                            {loginNationality === 'PERUANO' ? t.authLabelDniRuc : t.authLabelPassport}
                          </label>
                          <input
                            type="text"
                            required
                            autoFocus
                            inputMode={loginNationality === 'EXTRANJERO' ? 'text' : 'numeric'}
                            maxLength={loginNationality === 'EXTRANJERO' ? 20 : 11}
                            value={loginDocNumero}
                            onChange={(e) => {
                              setLoginError(null);
                              if (loginNationality === 'EXTRANJERO') {
                                setLoginDocNumero(e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, ''));
                              } else {
                                setLoginDocNumero(e.target.value.replace(/\D/g, ''));
                              }
                            }}
                            placeholder={
                              loginNationality === 'PERUANO' ? 'Ej: 44556677 o 20601234565' : 'Ej: PA998877'
                            }
                            className="flex-1 min-w-0 w-full min-h-[44px] bg-transparent text-sm font-mono-tabular font-semibold text-[#041E42] placeholder:text-[#7B8694] focus:outline-none"
                          />
                        </div>

                        <div className="py-3.5 flex items-center gap-2 sm:gap-3 min-w-0 w-full">
                          <label className="w-24 sm:w-28 text-xs sm:text-sm font-semibold text-[#041E42] shrink-0">
                            {t.authLabelPassword}
                          </label>
                          <input
                            type={loginShowPassword ? 'text' : 'password'}
                            required
                            value={loginPassword}
                            onChange={(e) => {
                              setLoginPassword(e.target.value);
                              setLoginError(null);
                            }}
                            placeholder={t.authLoginPlaceholderPass}
                            className="flex-1 min-w-0 w-full min-h-[44px] bg-transparent text-sm text-[#041E42] placeholder:text-[#7B8694] focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => setLoginShowPassword((v) => !v)}
                            aria-label={loginShowPassword ? 'Ocultar contraseña' : 'Ver contraseña'}
                            className="min-h-[40px] min-w-[40px] flex items-center justify-center text-[#4F5B69] shrink-0"
                          >
                            {loginShowPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                          </button>
                        </div>
                      </div>

                      {loginError && (
                        <div className="rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700 font-medium">
                          {loginError}
                        </div>
                      )}
                    </div>

                    <div className="space-y-4 pt-2">
                      <button
                        type="submit"
                        disabled={loginLoading}
                        className="w-full min-h-[52px] rounded-2xl bg-[#041E42] hover:bg-[#0A2B5C] text-[#F6C700] text-sm font-extrabold shadow-sm transition-colors disabled:opacity-60 chuspa-tactile-btn"
                      >
                        {loginLoading ? t.authVerifyingCreds : t.authLoginSubmit}
                      </button>

                      <div className="flex items-center justify-between text-xs text-[#041E42] pt-1">
                        <button
                          type="button"
                          onClick={() => {
                            setRegError(null);
                            setScreen('REGISTER');
                          }}
                          className="font-semibold underline"
                        >
                          {t.authCreateNewAccount}
                        </button>
                        <button
                          type="button"
                          onClick={() => onSwitchOperationalView('CENTRAL_SOS')}
                          className="text-rose-600 font-semibold"
                        >
                          {t.authOpSos}
                        </button>
                      </div>
                    </div>
                  </motion.form>
                )}
                </AnimatePresence>
              </section>
            </div>
          </div>
        </div>
      )}

      {/* Modal Selector de Idioma Global + Código de País */}
      {languageModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t.authLangModalTitle}
          className="pointer-events-auto fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
        >
          <div className="w-full max-w-md bg-white text-[#041E42] rounded-3xl overflow-hidden shadow-2xl border border-[#E2D9C6]">
            <div className="px-4 py-3 border-b border-[#E2D9C6] bg-[#FAF7F0] flex items-center justify-between">
              <button
                type="button"
                onClick={() => setLanguageModalOpen(false)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center text-[#4F5B69]"
              >
                <X className="w-5 h-5" />
              </button>
              <div className="text-center">
                <h3 className="text-base font-bold text-[#041E42]">{t.authLangModalTitle}</h3>
                <p className="text-[11px] text-[#4F5B69]">{t.authLangModalSubtitle}</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  const chosen = findLanguageOption(pendingLanguage);
                  setLanguage(pendingLanguage);
                  if (chosen && chosen.id !== 'auto') {
                    setRegPaisCodigo(chosen.dialCode);
                    setRegPaisIso(chosen.countryIso);
                  }
                  onLanguageChange?.(pendingLanguage);
                  setLanguageModalOpen(false);
                }}
                className="min-h-[36px] px-3.5 rounded-xl bg-[#041E42] text-[#F6C700] text-xs font-bold"
              >
                {t.save}
              </button>
            </div>
            <div className="p-3 border-b border-[#EFE9DA] bg-[#F5F2EA]">
              <div className="flex items-center gap-2 px-3 rounded-xl bg-white border border-[#D5CBB8]">
                <Search className="w-4 h-4 text-[#7B8694] shrink-0" />
                <input
                  type="text"
                  value={languageSearch}
                  onChange={(e) => setLanguageSearch(e.target.value)}
                  placeholder={t.authLangSearchPlaceholder}
                  className="w-full min-w-0 min-h-[40px] bg-transparent text-sm text-[#041E42] focus:outline-none"
                />
              </div>
            </div>
            <div className="max-h-[60vh] overflow-y-auto divide-y divide-[#EFE9DA]">
              {filteredLanguages.map((lang) => {
                const active = pendingLanguage === lang.label || pendingLanguage === lang.name;
                return (
                  <button
                    key={lang.id}
                    type="button"
                    onClick={() => {
                      setPendingLanguage(lang.label);
                      setLanguage(lang.label);
                      if (lang.id !== 'auto') {
                        setRegPaisCodigo(lang.dialCode);
                        setRegPaisIso(lang.countryIso);
                      }
                      onLanguageChange?.(lang.label);
                    }}
                    className="w-full min-h-[50px] px-4 flex items-center justify-between gap-3 text-left text-sm hover:bg-[#FAF7F0]"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="text-lg shrink-0">{lang.flag}</span>
                      <div className="min-w-0">
                        <p className="font-medium text-[#041E42] truncate">{lang.name}</p>
                        <p className="text-[11px] text-[#4F5B69] truncate">
                          {lang.countryName} · {lang.countryIso}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-mono-tabular text-xs font-semibold text-[#041E42] bg-[#FAF7F0] border border-[#E2D9C6] px-2 py-0.5 rounded-md">
                        {lang.dialCode}
                      </span>
                      {active && <Check className="w-4 h-4 text-[#16A34A]" />}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Modal Selector País / Región */}
      {countryModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Seleccionar país o región"
          className="pointer-events-auto fixed inset-0 z-50 bg-black/72 flex items-center justify-center p-4"
        >
          <div className="w-full max-w-md bg-white text-[#041E42] rounded-3xl overflow-hidden shadow-2xl border border-[#E2D9C6]">
            <div className="px-4 py-3 border-b border-[#E2D9C6] bg-[#FAF7F0] flex items-center justify-between">
              <h3 className="text-base font-bold text-[#041E42]">País / Región</h3>
              <button
                type="button"
                onClick={() => setCountryModalOpen(false)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center text-[#4F5B69]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-3 border-b border-[#EFE9DA] bg-[#F5F2EA]">
              <div className="flex items-center gap-2 px-3 rounded-xl bg-white border border-[#D5CBB8]">
                <Search className="w-4 h-4 text-[#7B8694] shrink-0" />
                <input
                  type="text"
                  value={countrySearch}
                  onChange={(e) => setCountrySearch(e.target.value)}
                  placeholder="Buscar país o código (+51, +1...)"
                  className="w-full min-w-0 min-h-[40px] bg-transparent text-sm text-[#041E42] focus:outline-none"
                />
              </div>
            </div>
            <div className="max-h-[58vh] overflow-y-auto divide-y divide-[#EFE9DA]">
              {filteredCountries.map((c) => (
                <button
                  key={`${c.iso}-${c.dialCode}`}
                  type="button"
                  onClick={() => {
                    setRegPaisCodigo(c.dialCode);
                    setRegPaisIso(c.iso);
                    setCountryModalOpen(false);
                  }}
                  className="w-full min-h-[48px] px-5 flex items-center justify-between text-left text-sm hover:bg-[#FAF7F0]"
                >
                  <span className="truncate pr-2">
                    {c.flag} {c.name}
                  </span>
                  <span className="font-mono-tabular text-xs font-semibold text-[#041E42] shrink-0">
                    {c.dialCode}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Modal Términos de Servicio / Política de Privacidad */}
      {legalModal && (
        <div
          role="dialog"
          aria-modal="true"
          className="pointer-events-auto fixed inset-0 z-50 bg-black/72 flex items-center justify-center p-4"
        >
          <div className="w-full max-w-lg bg-white dark:bg-[#141E16] text-[#041E42] dark:text-[#F5F2E9] rounded-3xl overflow-hidden shadow-2xl border border-[#E2D9C6] dark:border-[#C8AE5E]/25">
            <div className="px-5 py-4 border-b border-[#E2D9C6] dark:border-white/10 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FileText className="w-4 h-4 text-[#A6904B]" />
                <h3 className="text-base font-bold">
                  {legalModal === 'TERMS' ? 'Términos de servicio de La Chuspa' : 'Política de Privacidad'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setLegalModal(null)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center text-[#6B7280]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 max-h-[60vh] overflow-y-auto text-xs sm:text-sm text-[#4F5B69] dark:text-[#C8CFC4] space-y-3 leading-relaxed">
              {legalModal === 'TERMS' ? (
                <>
                  <p>
                    1. <strong>Identidad verificada:</strong> La Chuspa valida tu documento (DNI o RUC con RENIEC/SUNAT, o Pasaporte para visitantes extranjeros) y tu número de WhatsApp para garantizar operaciones seguras en taxis, comercios y emergencias SOS.
                  </p>
                  <p>
                    2. <strong>Uso del Agente y Pagos:</strong> Las tarifas mostradas corresponden a comercios y conductores registrados. Los cobros con Yape/Plin se procesan bajo confirmación del usuario.
                  </p>
                  <p>
                    3. <strong>Conducta:</strong> Está prohibido suplantar documentos o generar pedidos ficticios.
                  </p>
                </>
              ) : (
                <>
                  <p>
                    Tu documento, dirección fiscal y WhatsApp se utilizan únicamente para validar tu cuenta, autocompletar comprobantes electrónicos (Boleta/Factura) y coordinar entregas o auxilios SOS.
                  </p>
                  <p>
                    Las contraseñas y códigos OTP de WhatsApp se protegen mediante hash criptográfico seguro. Puedes editar tu perfil o cambiar tu contraseña en cualquier momento desde Yo &gt; Configuración.
                  </p>
                </>
              )}
            </div>
            <div className="p-4 border-t border-[#E2D9C6] dark:border-white/10 flex justify-end">
              <button
                type="button"
                onClick={() => {
                  setRegTermsAccepted(true);
                  setLegalModal(null);
                }}
                className="min-h-[44px] px-5 rounded-xl bg-[#041E42] dark:bg-[#A6904B] text-[#F6C700] dark:text-white text-xs font-bold"
              >
                Aceptar y cerrar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Verificación de Seguridad (Info -> Puzle Deslizante) */}
      {securityModalStep !== 'NONE' && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Verificación de seguridad"
          className="pointer-events-auto fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
        >
          <div className="w-full max-w-md bg-white dark:bg-[#141E16] text-[#041E42] dark:text-[#F5F2E9] rounded-3xl overflow-hidden shadow-2xl border border-[#E2D9C6] dark:border-[#C8AE5E]/25">
            <div className="px-4 py-3 flex items-center justify-between border-b border-[#E2D9C6] dark:border-white/10">
              <button
                type="button"
                onClick={() => setSecurityModalStep('NONE')}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center text-[#6B7280]"
              >
                <X className="w-5 h-5" />
              </button>
              <span className="text-sm font-bold">Verificación de seguridad</span>
              <span className="w-10" />
            </div>

            {securityModalStep === 'INFO' ? (
              <div className="p-7 text-center space-y-6">
                <div className="w-16 h-16 rounded-full border-2 border-[#1D56F0] text-[#1D56F0] mx-auto flex items-center justify-center">
                  <Info className="w-8 h-8" />
                </div>
                <div className="space-y-2">
                  <h3 className="text-xl font-bold">Verificación de seguridad</h3>
                  <p className="text-sm text-[#4F5B69] dark:text-[#C8CFC4] leading-relaxed">
                    Por cuestiones de seguridad de su cuenta, verifique el código de verificación de seguridad para proceder con el registro.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSecurityModalStep('PUZZLE')}
                  className="w-full min-h-[48px] rounded-xl bg-[#041E42] hover:bg-[#0A2B5C] text-[#F6C700] text-sm font-bold"
                >
                  Empezar
                </button>
              </div>
            ) : (
              <div className="p-6 space-y-5">
                <div className="text-center space-y-1">
                  <h3 className="text-base font-bold">Deslice y arme el puzle</h3>
                  <p className="text-xs text-[#4F5B69] dark:text-[#C8CFC4]">
                    Desliza la barra hasta encajar la pieza dorada sobre la silueta de Cusco.
                  </p>
                </div>

                {/* Escena visual del puzle */}
                <div className="relative h-40 rounded-2xl overflow-hidden border border-black/10 bg-[#041E42]">
                  <img
                    src={welcomeCuscoImg}
                    alt="Puzle de seguridad"
                    className="w-full h-full object-cover opacity-75"
                  />
                  {/* Silueta destino */}
                  <div
                    style={{ left: `${puzzleTarget}%` }}
                    className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-12 h-12 rounded-xl border-2 border-dashed border-white bg-black/45 shadow-inner"
                  />
                  {/* Pieza móvil */}
                  <div
                    style={{ left: `${puzzleSlider}%` }}
                    className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-12 h-12 rounded-xl border-2 border-[#F6C700] bg-[#A6904B]/90 shadow-lg flex items-center justify-center text-white font-bold"
                  >
                    <ShieldCheck className="w-5 h-5" />
                  </div>
                </div>

                <div className="space-y-2">
                  <input
                    type="range"
                    min={10}
                    max={90}
                    value={puzzleSlider}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      setPuzzleSlider(val);
                      setPuzzleError(null);
                    }}
                    onMouseUp={(e) => handlePuzzleRelease(Number((e.target as HTMLInputElement).value))}
                    onTouchEnd={(e) => handlePuzzleRelease(Number((e.target as HTMLInputElement).value))}
                    aria-label="Deslizar pieza del puzle"
                    className="w-full accent-[#A6904B] h-3 cursor-pointer"
                  />
                  <div className="flex items-center justify-between text-[11px] text-[#4F5B69] dark:text-[#C8CFC4]">
                    <span>Arrastra el control y suelta al alinear</span>
                    <button
                      type="button"
                      onClick={() => handlePuzzleRelease(puzzleSlider)}
                      className="text-[#8C7330] dark:text-[#C8AE5E] font-bold"
                    >
                      Confirmar posición
                    </button>
                  </div>
                </div>

                {puzzleError && (
                  <p className="text-xs text-rose-600 dark:text-rose-400 font-medium text-center">
                    {puzzleError}
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

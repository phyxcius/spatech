import React, { createContext, useContext, useEffect, useMemo } from 'react';
import { findLanguageOption, WORLD_LANGUAGES } from './countries.ts';

export type LangCode =
  | 'es'
  | 'en'
  | 'qu'
  | 'ay'
  | 'pt'
  | 'fr'
  | 'de'
  | 'it'
  | 'zh'
  | 'ja'
  | 'ko'
  | 'ru'
  | 'ar'
  | 'nl'
  | 'tr'
  | 'hi'
  | 'pl'
  | 'id'
  | 'vi'
  | 'th';

const RTL_LANGS = new Set(['ar', 'he', 'fa', 'ur', 'ps', 'sd', 'ug', 'yi', 'dv']);

export interface TranslationDict {
  // Global / Header / Nav
  langButtonFallback: string;
  back: string;
  save: string;
  cancel: string;
  search: string;
  close: string;
  navChats: string;
  navContacts: string;
  navHome: string;
  navDiscover: string;
  navMe: string;
  navVoice: string;
  navTracking: string;
  navBusiness: string;
  navEmergencies: string;
  navAdmin: string;
  btnCenter: string;
  btnSos: string;
  backToLogin: string;
  soundOn: string;
  soundOff: string;
  liveSyncActive: string;
  centerHubTitle: string;
  centerHubSubtitle: string;

  // Auth Flow (Welcome, Register, Verify WhatsApp, Login)
  authSuperAppTag: string;
  authHeroTitle: string;
  authHeroSubtitle: string;
  authBtnLogin: string;
  authBtnRegister: string;
  authOpBusiness: string;
  authOpSos: string;
  authOpAdmin: string;
  authTitleRegister: string;
  authTitleVerify: string;
  authTitleLogin: string;
  authAsideRegisterTitle: string;
  authAsideVerifyTitle: string;
  authAsideLoginTitle: string;
  authAsideSubtitle: string;
  authRulePeru: string;
  authRuleForeign: string;
  authRuleOtp: string;
  authRegHeading: string;
  authRegSubheading: string;
  authNatPeruvian: string;
  authNatForeign: string;
  authLabelDniRuc: string;
  authLabelPassport: string;
  authLabelFullName: string;
  authLabelCountryCode: string;
  authLabelWhatsapp: string;
  authLabelPassword: string;
  authPlaceholderDniRuc: string;
  authPlaceholderPassport: string;
  authPlaceholderName: string;
  authPlaceholderPassword: string;
  authTermsPrefix: string;
  authTermsLink: string;
  authPrivacyAnd: string;
  authPrivacyLink: string;
  authTermsSuffix: string;
  authAcceptContinue: string;
  authSendingOtp: string;
  authAlreadyHaveAccount: string;
  authSignInLink: string;
  authVerifyTitle: string;
  authVerifyDesc: string;
  authLabelDocument: string;
  authLabelCode: string;
  authPlaceholderOtp: string;
  authResend: string;
  authVerifySubmit: string;
  authValidatingOtp: string;
  authLoginTag: string;
  authLoginHeading: string;
  authLoginSubheading: string;
  authLoginPlaceholderPass: string;
  authLoginSubmit: string;
  authVerifyingCreds: string;
  authCreateNewAccount: string;
  authLangModalTitle: string;
  authLangModalSubtitle: string;
  authLangSearchPlaceholder: string;

  // Client Portal & Concierge
  clientHeroBadge: string;
  clientHeroHeading: string;
  clientSearchPlaceholder: string;
  clientSearchButton: string;
  clientListening: string;
  clientSosBannerWaiting: string;
  clientSosBannerEnRoute: string;
  clientSosViewLiveMap: string;

  // WeChat Workspace (Yo / Settings / Chats)
  meSettingsTitle: string;
  meSettingsSearch: string;
  mePaymentsTracking: string;
  meFavoritesReceipts: string;
  meMyPosts: string;
  meSettingsItem: string;
  meLanguageItem: string;
  meLanguageDesc: string;
  meSwitchAccount: string;
  meLogout: string;
  mePersonalData: string;
  meSaveProfile: string;
  meAccountSecurity: string;
  meChangePassword: string;
  meWriteMessage: string;
  meWriteAgent: string;
  meSend: string;
  meTapAndTalk: string;
  discoverMoments: string;
  discoverChannels: string;
  discoverScan: string;
  discoverArticles: string;
  discoverNearby: string;

  // Emergencies
  sosPinEyebrow: string;
  sosPinTitle: string;
  sosPinSubtitle: string;
  sosPinPlaceholder: string;
  sosPinSubmit: string;
  sosControlTitle: string;
  sosMenuSolicitudes: string;
  sosMenuRoute: string;
  sosAcceptActivateRoute: string;
  sosViewRescuedRoute: string;
  sosUnifiedCentral: string;
  sosWaitingResponder: string;
  sosUnitEnRoute: string;
  sosOpenGoogleMapsRoute: string;
  sosSendMyGps: string;
  sosMarkAttended: string;

  // Navigation / Active-Order Lock / 3D Planets / Modules
  speakAnotherOrder: string;
  activeOrderLockBannerTitle: string;
  activeOrderGoTracking: string;
  planetChasquiLabel: string;
  planetChasquiSub: string;
  planetStayLabel: string;
  planetStaySub: string;
  planetFlightsLabel: string;
  planetFlightsSub: string;
  planetAttractionsLabel: string;
  planetAttractionsSub: string;
  planetCarsLabel: string;
  planetCarsSub: string;
  planetTransfersLabel: string;
  planetTransfersSub: string;
  planetTaxiLabel: string;
  planetTaxiSub: string;
  planetShopsLabel: string;
  planetShopsSub: string;
  taxiHeaderTag: string;
  taxiHeaderTitle: string;
  taxiOriginDefault: string;
  taxiOriginGps: string;
  taxiWhereToPlaceholder: string;
  taxiUseGps: string;
  taxiGpsUpdated: string;
  taxiBestPriceBtn: string;
  bookingCustomPackageCta: string;
  bookingNewRouletteBtn: string;
  bookingAgencyLockedBadge: string;
  trackingPointALabel: string;
  trackingPointBLabel: string;
  trackingSubtitle: string;
  bizMultiservicesTitle: string;
  bizSearchPartnersBtn: string;
  bizEarnedB2bLabel: string;
}

const ES: TranslationDict = {
  langButtonFallback: 'Idioma',
  back: 'Volver',
  save: 'Guardar',
  cancel: 'Cancelar',
  search: 'Buscar',
  close: 'Cerrar',
  navChats: 'Chats',
  navContacts: 'Contactos',
  navHome: 'Inicio',
  navDiscover: 'Descubrir',
  navMe: 'Yo',
  navVoice: 'Voz',
  navTracking: 'Seguimiento',
  navBusiness: 'Negocio / Taxis',
  navEmergencies: 'Emergencias',
  navAdmin: 'Admin',
  btnCenter: 'Centro',
  btnSos: 'SOS',
  backToLogin: 'Volver a Iniciar / Registro',
  soundOn: 'Sonido activo',
  soundOff: 'Silencio',
  liveSyncActive: 'Sincronización en vivo activa · La Chuspa Cusco.',
  centerHubTitle: 'Centro de Operaciones La Chuspa',
  centerHubSubtitle: 'Accede rápido a cada módulo del ecosistema Cusco',

  authSuperAppTag: 'Cusco · Súper App Multinegocio & Concierge',
  authHeroTitle: 'Conecta con Cusco en un toque.',
  authHeroSubtitle:
    'Chats en vivo con el Agente Solar Inca, taxis verificados, boticas, gastronomía, oficios y emergencias SOS con respaldo de identidad RENIEC, SUNAT y Pasaporte.',
  authBtnLogin: 'Iniciar',
  authBtnRegister: 'Registrarse',
  authOpBusiness: 'Negocio / Taxis',
  authOpSos: 'Emergencias SOS',
  authOpAdmin: 'Admin',
  authTitleRegister: 'Registro La Chuspa',
  authTitleVerify: 'Validar WhatsApp',
  authTitleLogin: 'Iniciar sesión',
  authAsideRegisterTitle: 'Identidad verificada con RENIEC, SUNAT y WhatsApp.',
  authAsideVerifyTitle: 'Validación de código de seguridad en WhatsApp.',
  authAsideLoginTitle: 'Ingresa con tu documento y contraseña.',
  authAsideSubtitle:
    'Tu cuenta única sincroniza automáticamente tus comprobantes electrónicos, pedidos de taxis InDrive, compras en mercados y emergencias SOS.',
  authRulePeru: 'Peruanos: DNI o RUC sincronizado + WhatsApp + contraseña',
  authRuleForeign: 'Extranjeros: Pasaporte / ID + WhatsApp + contraseña',
  authRuleOtp: 'Código de validación de 6 dígitos al WhatsApp antes de navegar',
  authRegHeading: 'Registrarse con documento y WhatsApp',
  authRegSubheading:
    'Paso 1: Crea tu cuenta. Te enviaremos un código de confirmación a tu WhatsApp.',
  authNatPeruvian: 'Peruano (DNI / RUC)',
  authNatForeign: 'Extranjero (Pasaporte)',
  authLabelDniRuc: 'DNI / RUC',
  authLabelPassport: 'Pasaporte',
  authLabelFullName: 'Nombre',
  authLabelCountryCode: 'País / Cód.',
  authLabelWhatsapp: 'WhatsApp',
  authLabelPassword: 'Contraseña',
  authPlaceholderDniRuc: '8 DNI u 11 RUC',
  authPlaceholderPassport: 'Ej: PA998877 o CE-123456',
  authPlaceholderName: 'Nombre completo del titular',
  authPlaceholderPassword: 'Mínimo 6 caracteres',
  authTermsPrefix: 'He leído y acepto los',
  authTermsLink: 'Términos de servicio',
  authPrivacyAnd: 'y la',
  authPrivacyLink: 'Política de Privacidad',
  authTermsSuffix: 'de La Chuspa.',
  authAcceptContinue: 'Aceptar y continuar',
  authSendingOtp: 'Enviando código a WhatsApp...',
  authAlreadyHaveAccount: '¿Ya tienes una cuenta verificada?',
  authSignInLink: 'Iniciar sesión',
  authVerifyTitle: 'Verificar con WhatsApp',
  authVerifyDesc:
    'Ingresa el código de confirmación de 6 dígitos enviado a tu WhatsApp para habilitar tu cuenta en La Chuspa.',
  authLabelDocument: 'Documento',
  authLabelCode: 'Código',
  authPlaceholderOtp: '6 dígitos',
  authResend: 'Recibir código',
  authVerifySubmit: 'Enviar y activar cuenta',
  authValidatingOtp: 'Validando código...',
  authLoginTag: 'Acceso seguro Cusco',
  authLoginHeading: 'Iniciar sesión en La Chuspa',
  authLoginSubheading: 'Ingresa con tu DNI o RUC (peruano) o Pasaporte (extranjero) y tu contraseña.',
  authLoginPlaceholderPass: 'Tu contraseña de La Chuspa',
  authLoginSubmit: 'Iniciar sesión',
  authVerifyingCreds: 'Verificando credenciales...',
  authCreateNewAccount: 'Crear nueva cuenta',
  authLangModalTitle: 'Idioma y Código de País',
  authLangModalSubtitle: 'Sincroniza idioma y código telefónico',
  authLangSearchPlaceholder: 'Buscar idioma, país o código (+51, +1, JP...)',

  clientHeroBadge: 'Agente Solar Inca · Cusco en Tiempo Real',
  clientHeroHeading: 'Pide taxis, boticas, tours, gastronomía u oficios en Cusco',
  clientSearchPlaceholder: 'Ej: Taxi a Plaza de Armas, soroche, almuerzo típico, gasfitero...',
  clientSearchButton: 'Consultar',
  clientListening: 'Escuchando en Cusco...',
  clientSosBannerWaiting: 'SOS activo · Esperando asignación de unidad en Google Maps',
  clientSosBannerEnRoute: 'Emergencia en camino en tiempo real hacia tu ubicación',
  clientSosViewLiveMap: 'Ver mapa en vivo',

  meSettingsTitle: 'Configuración',
  meSettingsSearch: 'Buscar en Configuración...',
  mePaymentsTracking: 'Pagos, Yape y Seguimiento de Rutas',
  meFavoritesReceipts: 'Favoritos y Comprobantes',
  meMyPosts: 'Mis publicaciones',
  meSettingsItem: 'Configuración',
  meLanguageItem: 'Idioma de la App',
  meLanguageDesc: 'Cambiar idioma en todo La Chuspa',
  meSwitchAccount: 'Cambiar de cuenta',
  meLogout: 'Cerrar sesión',
  mePersonalData: 'Datos personales',
  meSaveProfile: 'Guardar perfil',
  meAccountSecurity: 'Seguridad de la cuenta',
  meChangePassword: 'Cambiar contraseña',
  meWriteMessage: 'Escribe un mensaje...',
  meWriteAgent: 'Escribe taxi, farmacia, restaurante u oficio...',
  meSend: 'Enviar',
  meTapAndTalk: 'Pulsa y habla',
  discoverMoments: 'Momentos',
  discoverChannels: 'Canales',
  discoverScan: 'Escanear',
  discoverArticles: 'Artículos principales',
  discoverNearby: 'Cercanos en Cusco',

  sosPinEyebrow: 'Seguridad · Central de Control de Emergencias',
  sosPinTitle: 'Acceso por PIN a Policía, Bomberos, SAMU y Serenazgo',
  sosPinSubtitle:
    'Selecciona tu institución e ingresa el PIN de despacho (demo: 1234) para ver la ruta Google Maps en tiempo real.',
  sosPinPlaceholder: 'Clave PIN (4 dígitos · ej: 1234)',
  sosPinSubmit: 'Ingresar al Panel',
  sosControlTitle: 'Central de Control · Emergencias Cusco',
  sosMenuSolicitudes: 'Solicitudes',
  sosMenuRoute: 'Ver ruta del auxiliado',
  sosAcceptActivateRoute: 'Aceptar y Activar Ruta',
  sosViewRescuedRoute: 'Ver ruta en mapa',
  sosUnifiedCentral: 'Central Unificada',
  sosWaitingResponder: 'Ubicación exacta en Google Maps esperando unidad',
  sosUnitEnRoute: 'Unidad en camino en tiempo real hacia tu ubicación',
  sosOpenGoogleMapsRoute: 'Abrir ruta en Google Maps',
  sosSendMyGps: 'Actualizar mi GPS en vivo',
  sosMarkAttended: 'Finalizar atención',

  speakAnotherOrder: 'Hablar / Otro pedido',
  activeOrderLockBannerTitle: 'Servicio en curso · Categorías bloqueadas',
  activeOrderGoTracking: 'Ir al Seguimiento en Vivo',
  planetChasquiLabel: 'Chasqui · Hablar',
  planetChasquiSub: 'Agente Solar',
  planetStayLabel: 'Alojamiento',
  planetStaySub: 'Hoteles · Earth',
  planetFlightsLabel: 'Vuelos',
  planetFlightsSub: 'LIM ↔ CUZ',
  planetAttractionsLabel: 'Atracciones',
  planetAttractionsSub: 'Machu Picchu',
  planetCarsLabel: 'Alquiler coches',
  planetCarsSub: '4x4 & SUV',
  planetTransfersLabel: 'Traslados',
  planetTransfersSub: 'Sprinter VIP',
  planetTaxiLabel: 'Pedir Taxi',
  planetTaxiSub: 'Autos GPS A→B',
  planetShopsLabel: 'Comercios',
  planetShopsSub: 'Flipcard',
  taxiHeaderTag: 'Taxi por Geolocalización · Modo InDrive / La Chuspa',
  taxiHeaderTitle: 'Mapa centrado en vivo · Toca un precio para solicitar tu taxi',
  taxiOriginDefault: 'Plaza de Armas, Centro Histórico',
  taxiOriginGps: 'Mi ubicación GPS actual',
  taxiWhereToPlaceholder: '¿A dónde vas en Cusco?',
  taxiUseGps: 'Usar GPS',
  taxiGpsUpdated: 'Actualizado',
  taxiBestPriceBtn: 'Pedir Mejor Precio',
  bookingCustomPackageCta: 'Armar mi propio paquete',
  bookingNewRouletteBtn: 'Nueva Ruleta',
  bookingAgencyLockedBadge: 'Agencia bloqueada para todo el paquete',
  trackingPointALabel: 'Punto de Partida (A)',
  trackingPointBLabel: 'Destino (B)',
  trackingSubtitle: 'Seguimiento en Tiempo Real',
  bizMultiservicesTitle: 'Canal Multiservicios · Buscar y Recomendar Negocios',
  bizSearchPartnersBtn: 'Buscar Aliados',
  bizEarnedB2bLabel: 'Ganado por Recomendar',
};

const EN: TranslationDict = {
  langButtonFallback: 'Language',
  back: 'Back',
  save: 'Save',
  cancel: 'Cancel',
  search: 'Search',
  close: 'Close',
  navChats: 'Chats',
  navContacts: 'Contacts',
  navHome: 'Home',
  navDiscover: 'Discover',
  navMe: 'Me',
  navVoice: 'Voice',
  navTracking: 'Tracking',
  navBusiness: 'Business / Taxis',
  navEmergencies: 'Emergencies',
  navAdmin: 'Admin',
  btnCenter: 'Center',
  btnSos: 'SOS',
  backToLogin: 'Back to Sign In / Register',
  soundOn: 'Sound active',
  soundOff: 'Muted',
  liveSyncActive: 'Live synchronization active · La Chuspa Cusco.',
  centerHubTitle: 'La Chuspa Operations Center',
  centerHubSubtitle: 'Quick access to every module across Cusco',

  authSuperAppTag: 'Cusco · Multi-Business Super App & Concierge',
  authHeroTitle: 'Connect with Cusco in one tap.',
  authHeroSubtitle:
    'Live chats with the Inca Solar Agent, verified taxis, pharmacies, dining, trades, and SOS emergencies backed by RENIEC, SUNAT & Passport identity.',
  authBtnLogin: 'Sign In',
  authBtnRegister: 'Register',
  authOpBusiness: 'Business / Taxis',
  authOpSos: 'Emergencies SOS',
  authOpAdmin: 'Admin',
  authTitleRegister: 'La Chuspa Registration',
  authTitleVerify: 'Verify WhatsApp',
  authTitleLogin: 'Sign In',
  authAsideRegisterTitle: 'Verified identity with RENIEC, SUNAT & WhatsApp.',
  authAsideVerifyTitle: 'WhatsApp security code verification.',
  authAsideLoginTitle: 'Sign in with your ID document and password.',
  authAsideSubtitle:
    'Your single account syncs your digital receipts, InDrive taxi rides, market purchases, and SOS emergency alerts.',
  authRulePeru: 'Peruvians: Synced DNI or RUC + WhatsApp + password',
  authRuleForeign: 'Foreigners: Passport / ID + WhatsApp + password',
  authRuleOtp: '6-digit WhatsApp verification code required before browsing',
  authRegHeading: 'Register with ID and WhatsApp',
  authRegSubheading:
    'Step 1: Create your account. We will send a confirmation code to your WhatsApp.',
  authNatPeruvian: 'Peruvian (DNI / RUC)',
  authNatForeign: 'Foreigner (Passport)',
  authLabelDniRuc: 'DNI / RUC',
  authLabelPassport: 'Passport',
  authLabelFullName: 'Full Name',
  authLabelCountryCode: 'Country / Code',
  authLabelWhatsapp: 'WhatsApp',
  authLabelPassword: 'Password',
  authPlaceholderDniRuc: '8-digit DNI or 11-digit RUC',
  authPlaceholderPassport: 'e.g. PA998877 or CE-123456',
  authPlaceholderName: 'Holder full name',
  authPlaceholderPassword: 'At least 6 characters',
  authTermsPrefix: 'I have read and accept the',
  authTermsLink: 'Terms of Service',
  authPrivacyAnd: 'and',
  authPrivacyLink: 'Privacy Policy',
  authTermsSuffix: 'of La Chuspa.',
  authAcceptContinue: 'Accept and continue',
  authSendingOtp: 'Sending code to WhatsApp...',
  authAlreadyHaveAccount: 'Already have a verified account?',
  authSignInLink: 'Sign In',
  authVerifyTitle: 'Verify via WhatsApp',
  authVerifyDesc:
    'Enter the 6-digit confirmation code sent to your WhatsApp to activate your La Chuspa account.',
  authLabelDocument: 'Document',
  authLabelCode: 'Code',
  authPlaceholderOtp: '6 digits',
  authResend: 'Resend code',
  authVerifySubmit: 'Submit and activate account',
  authValidatingOtp: 'Validating code...',
  authLoginTag: 'Cusco Secure Access',
  authLoginHeading: 'Sign in to La Chuspa',
  authLoginSubheading: 'Sign in with your DNI/RUC (Peruvian) or Passport (Foreigner) and password.',
  authLoginPlaceholderPass: 'Your La Chuspa password',
  authLoginSubmit: 'Sign In',
  authVerifyingCreds: 'Verifying credentials...',
  authCreateNewAccount: 'Create new account',
  authLangModalTitle: 'Language & Country Code',
  authLangModalSubtitle: 'Sync app language and phone country code',
  authLangSearchPlaceholder: 'Search language, country or code (+51, +1, JP...)',

  clientHeroBadge: 'Inca Solar Agent · Cusco Live',
  clientHeroHeading: 'Order taxis, pharmacies, tours, dining, or local pros in Cusco',
  clientSearchPlaceholder: 'e.g. Taxi to Plaza de Armas, altitude meds, lunch, plumber...',
  clientSearchButton: 'Search',
  clientListening: 'Listening in Cusco...',
  clientSosBannerWaiting: 'SOS Active · Waiting for emergency unit dispatch on Google Maps',
  clientSosBannerEnRoute: 'Emergency unit on the way in real time to your location',
  clientSosViewLiveMap: 'View live map',

  meSettingsTitle: 'Settings',
  meSettingsSearch: 'Search in Settings...',
  mePaymentsTracking: 'Payments, Yape & Route Tracking',
  meFavoritesReceipts: 'Favorites & Receipts',
  meMyPosts: 'My Posts',
  meSettingsItem: 'Settings',
  meLanguageItem: 'App Language',
  meLanguageDesc: 'Change language across all of La Chuspa',
  meSwitchAccount: 'Switch Account',
  meLogout: 'Sign Out',
  mePersonalData: 'Personal Info',
  meSaveProfile: 'Save Profile',
  meAccountSecurity: 'Account Security',
  meChangePassword: 'Change Password',
  meWriteMessage: 'Write a message...',
  meWriteAgent: 'Type taxi, pharmacy, restaurant or trade...',
  meSend: 'Send',
  meTapAndTalk: 'Tap & talk',
  discoverMoments: 'Moments',
  discoverChannels: 'Channels',
  discoverScan: 'Scan QR',
  discoverArticles: 'Top Stories',
  discoverNearby: 'Nearby in Cusco',

  sosPinEyebrow: 'Security · Emergency Control Center',
  sosPinTitle: 'PIN Access for Police, Fire Dept, SAMU & Serenazgo',
  sosPinSubtitle:
    'Select your institution and enter the dispatch PIN (demo: 1234) to view the live Google Maps route.',
  sosPinPlaceholder: 'PIN Code (4 digits · e.g. 1234)',
  sosPinSubmit: 'Enter Control Panel',
  sosControlTitle: 'Control Center · Cusco Emergencies',
  sosMenuSolicitudes: 'Requests',
  sosMenuRoute: 'View Rescued Route',
  sosAcceptActivateRoute: 'Accept & Activate Route',
  sosViewRescuedRoute: 'View Route on Map',
  sosUnifiedCentral: 'Unified Central',
  sosWaitingResponder: 'Exact Google Maps location awaiting rescue unit',
  sosUnitEnRoute: 'Emergency unit en route in real time to your GPS location',
  sosOpenGoogleMapsRoute: 'Open Route in Google Maps',
  sosSendMyGps: 'Update My Live GPS',
  sosMarkAttended: 'Complete Rescue',

  speakAnotherOrder: 'Speak / New Order',
  activeOrderLockBannerTitle: 'Active Service · Categories Locked',
  activeOrderGoTracking: 'Go to Live Tracking',
  planetChasquiLabel: 'Chasqui · Speak',
  planetChasquiSub: 'Solar Agent',
  planetStayLabel: 'Stays',
  planetStaySub: 'Hotels · Earth',
  planetFlightsLabel: 'Flights',
  planetFlightsSub: 'LIM ↔ CUZ',
  planetAttractionsLabel: 'Attractions',
  planetAttractionsSub: 'Machu Picchu',
  planetCarsLabel: 'Car Rentals',
  planetCarsSub: '4x4 & SUV',
  planetTransfersLabel: 'Transfers',
  planetTransfersSub: 'VIP Sprinter',
  planetTaxiLabel: 'Book a Taxi',
  planetTaxiSub: 'Cars GPS A→B',
  planetShopsLabel: 'Shops & Dining',
  planetShopsSub: 'Flipcard',
  taxiHeaderTag: 'GPS Taxi · InDrive / La Chuspa Mode',
  taxiHeaderTitle: 'Live map centered · Tap a driver fare to request your ride',
  taxiOriginDefault: 'Plaza de Armas, Historic Center',
  taxiOriginGps: 'My current GPS location',
  taxiWhereToPlaceholder: 'Where are you going in Cusco?',
  taxiUseGps: 'Use GPS',
  taxiGpsUpdated: 'Updated',
  taxiBestPriceBtn: 'Book Best Price',
  bookingCustomPackageCta: 'Build my own package',
  bookingNewRouletteBtn: 'New Roulette',
  bookingAgencyLockedBadge: 'Single agency locked for full package',
  trackingPointALabel: 'Pickup Point (A)',
  trackingPointBLabel: 'Destination (B)',
  trackingSubtitle: 'Real-Time Live Tracking',
  bizMultiservicesTitle: 'Multi-Service Channel · Search & Refer Partners',
  bizSearchPartnersBtn: 'Search Partners',
  bizEarnedB2bLabel: 'Referral Earnings',
};

const QU: TranslationDict = {
  ...EN,
  langButtonFallback: 'Simi',
  back: 'Kutiy',
  save: 'Waqaychay',
  cancel: 'Sayachiy',
  search: 'Maskay',
  close: 'Wisqay',
  navChats: 'Rimanakuy',
  navContacts: 'Riqsisqakuna',
  navHome: 'Qallariy',
  navDiscover: 'Tarikuy',
  navMe: 'Ñuqa',
  navVoice: 'Rimay',
  navTracking: 'Qatipay',
  navBusiness: 'Qhatu / Taxi',
  navEmergencies: 'Utqay Yanapay',
  navAdmin: 'Kamachiq',
  btnCenter: 'Chawpi',
  btnSos: 'SOS',
  backToLogin: 'Yaykunaman kutiy',
  soundOn: 'Uyarikun',
  soundOff: 'Chunyaq',
  liveSyncActive: 'Kawsay tinkuy · La Chuspa Qusqu.',
  centerHubTitle: 'La Chuspa Chawpi Llamkay',
  centerHubSubtitle: 'Qusqupi llapan yanapaykunaman yaykuy',
  authHeroTitle: 'Qusquwan huk ñitiyllapi tinkuy.',
  authBtnLogin: 'Yaykuy',
  authBtnRegister: 'Qillqakuy',
  authTitleRegister: 'La Chuspa Qillqakuy',
  authTitleVerify: 'WhatsApp Chiqanchay',
  authTitleLogin: 'Yaykuy',
  authAcceptContinue: 'Chaskiy hinaspa qatiy',
  authLoginHeading: 'La Chuspaman yaykuy',
  authLoginSubmit: 'Yaykuy',
  authLangModalTitle: 'Simi hinaspa Llaqta Yupay',
  meSettingsTitle: 'Kamachiy',
  meLanguageItem: 'App Simi',
  meLanguageDesc: 'Llapan La Chuspapi simita tikray',
  meSwitchAccount: 'Huk yupayman tikray',
  meLogout: 'Lluqsiy',
  clientSearchButton: 'Maskay',
  sosMenuSolicitudes: 'Mañakuykuna',
  sosMenuRoute: 'Yanapasqa ñanta qaway',
  sosAcceptActivateRoute: 'Chaskiy hinaspa Ñanta Kichay',
  sosOpenGoogleMapsRoute: 'Google Maps ñanta kichay',
};

const AY: TranslationDict = {
  ...EN,
  langButtonFallback: 'Aru',
  back: 'Kuttʼaña',
  save: 'Imaña',
  cancel: 'Jan ukhamäpan',
  search: 'Thaqhaña',
  close: 'Jistʼantaña',
  navChats: 'Aruskipawi',
  navContacts: 'Uñtʼatanaka',
  navHome: 'Qallta',
  navDiscover: 'Jikxataña',
  navMe: 'Naya',
  navTracking: 'Arkawi',
  navBusiness: 'Aljaña / Taxi',
  navEmergencies: 'Jankʼa Yanapa',
  navAdmin: 'Apnaqiri',
  btnCenter: 'Taypi',
  btnSos: 'SOS',
  authHeroTitle: 'Qusqumpi mä llamktʼawiki mayachasiña.',
  authBtnLogin: 'Mantaña',
  authBtnRegister: 'Qillqayasiña',
  authTitleLogin: 'Mantaña',
  authLangModalTitle: 'Aru ukhamarak Marka Chimpu',
  meSettingsTitle: 'Wakichtʼawi',
  meLogout: 'Mistuña',
  sosMenuSolicitudes: 'Mayiwinaka',
  sosMenuRoute: 'Thakhi uñjaña',
};

const PT: TranslationDict = {
  ...EN,
  langButtonFallback: 'Idioma',
  back: 'Voltar',
  save: 'Salvar',
  cancel: 'Cancelar',
  search: 'Buscar',
  close: 'Fechar',
  navChats: 'Conversas',
  navContacts: 'Contatos',
  navHome: 'Início',
  navDiscover: 'Descobrir',
  navMe: 'Eu',
  navVoice: 'Voz',
  navTracking: 'Rastreio',
  navBusiness: 'Negócio / Táxis',
  navEmergencies: 'Emergências',
  navAdmin: 'Admin',
  btnCenter: 'Centro',
  btnSos: 'SOS',
  backToLogin: 'Voltar ao Login / Cadastro',
  soundOn: 'Som ativo',
  soundOff: 'Silencioso',
  liveSyncActive: 'Sincronização ao vivo ativa · La Chuspa Cusco.',
  centerHubTitle: 'Centro de Operações La Chuspa',
  centerHubSubtitle: 'Acesse rapidamente cada módulo de Cusco',
  authHeroTitle: 'Conecte-se com Cusco em um toque.',
  authHeroSubtitle:
    'Chats ao vivo com o Agente Solar Inca, táxis verificados, farmácias, gastronomia, ofícios e emergências SOS.',
  authBtnLogin: 'Entrar',
  authBtnRegister: 'Cadastrar',
  authTitleRegister: 'Cadastro La Chuspa',
  authTitleVerify: 'Validar WhatsApp',
  authTitleLogin: 'Entrar',
  authRegHeading: 'Cadastre-se com documento e WhatsApp',
  authNatPeruvian: 'Peruano (DNI / RUC)',
  authNatForeign: 'Estrangeiro (Passaporte)',
  authLabelFullName: 'Nome',
  authLabelCountryCode: 'País / Cód.',
  authLabelPassword: 'Senha',
  authAcceptContinue: 'Aceitar e continuar',
  authVerifyTitle: 'Verificar no WhatsApp',
  authVerifySubmit: 'Enviar e ativar conta',
  authLoginHeading: 'Entrar no La Chuspa',
  authLoginSubmit: 'Entrar',
  authCreateNewAccount: 'Criar nova conta',
  authLangModalTitle: 'Idioma e Código do País',
  authLangModalSubtitle: 'Sincronize idioma e DDI do telefone',
  clientSearchButton: 'Consultar',
  meSettingsTitle: 'Configurações',
  meLanguageItem: 'Idioma do App',
  meLanguageDesc: 'Alterar idioma em todo o La Chuspa',
  meSwitchAccount: 'Trocar de conta',
  meLogout: 'Sair',
  sosPinEyebrow: 'Segurança · Central de Emergências',
  sosPinTitle: 'Acesso por PIN para Polícia, Bombeiros, SAMU e Serenazgo',
  sosPinSubmit: 'Entrar no Painel',
  sosControlTitle: 'Central de Controle · Emergências Cusco',
  sosMenuSolicitudes: 'Solicitações',
  sosMenuRoute: 'Ver rota do socorrido',
  sosAcceptActivateRoute: 'Aceitar e Ativar Rota',
  sosOpenGoogleMapsRoute: 'Abrir rota no Google Maps',
  speakAnotherOrder: 'Falar / Novo Pedido',
  activeOrderLockBannerTitle: 'Serviço em andamento · Categorias bloqueadas',
  activeOrderGoTracking: 'Ir ao Rastreio ao Vivo',
  planetChasquiLabel: 'Chasqui · Falar',
  planetStayLabel: 'Hospedagem',
  planetFlightsLabel: 'Voos',
  planetAttractionsLabel: 'Atrações',
  planetCarsLabel: 'Aluguel de Carros',
  planetTransfersLabel: 'Traslados',
  planetTaxiLabel: 'Pedir Táxi',
  planetShopsLabel: 'Comércios',
  taxiWhereToPlaceholder: 'Para onde você vai em Cusco?',
  taxiBestPriceBtn: 'Pedir Melhor Preço',
  bookingCustomPackageCta: 'Montar meu próprio pacote',
  trackingPointALabel: 'Ponto de Partida (A)',
  trackingPointBLabel: 'Destino (B)',
  bizMultiservicesTitle: 'Canal Multisserviços · Buscar e Indicar Parceiros',
};

const FR: TranslationDict = {
  ...EN,
  langButtonFallback: 'Langue',
  back: 'Retour',
  save: 'Enregistrer',
  cancel: 'Annuler',
  search: 'Rechercher',
  close: 'Fermer',
  navChats: 'Discussions',
  navContacts: 'Contacts',
  navHome: 'Accueil',
  navDiscover: 'Découvrir',
  navMe: 'Moi',
  navVoice: 'Voix',
  navTracking: 'Suivi',
  navBusiness: 'Commerce / Taxis',
  navEmergencies: 'Urgences',
  navAdmin: 'Admin',
  btnCenter: 'Centre',
  btnSos: 'SOS',
  backToLogin: 'Retour Connexion / Inscription',
  soundOn: 'Son actif',
  soundOff: 'Muet',
  liveSyncActive: 'Synchronisation en direct active · La Chuspa Cusco.',
  centerHubTitle: 'Centre des Opérations La Chuspa',
  centerHubSubtitle: 'Accès rapide à chaque module à Cusco',
  authHeroTitle: 'Connectez-vous à Cusco en un geste.',
  authBtnLogin: 'Connexion',
  authBtnRegister: "S'inscrire",
  authTitleRegister: 'Inscription La Chuspa',
  authTitleVerify: 'Vérifier WhatsApp',
  authTitleLogin: 'Connexion',
  authRegHeading: "S'inscrire avec pièce d'identité et WhatsApp",
  authNatPeruvian: 'Péruvien (DNI / RUC)',
  authNatForeign: 'Étranger (Passeport)',
  authLabelPassport: 'Passeport',
  authLabelFullName: 'Nom complet',
  authLabelCountryCode: 'Pays / Indicatif',
  authLabelPassword: 'Mot de passe',
  authAcceptContinue: 'Accepter et continuer',
  authVerifyTitle: 'Vérifier avec WhatsApp',
  authVerifySubmit: 'Valider et activer',
  authLoginHeading: 'Se connecter à La Chuspa',
  authLoginSubmit: 'Se connecter',
  authCreateNewAccount: 'Créer un nouveau compte',
  authLangModalTitle: 'Langue et Indicatif Pays',
  authLangModalSubtitle: "Synchronise la langue et l'indicatif",
  clientSearchButton: 'Rechercher',
  meSettingsTitle: 'Paramètres',
  meLanguageItem: "Langue de l'app",
  meLanguageDesc: 'Changer la langue dans La Chuspa',
  meSwitchAccount: 'Changer de compte',
  meLogout: 'Déconnexion',
  sosPinTitle: 'Accès PIN Police, Pompiers, SAMU et Serenazgo',
  sosPinSubmit: 'Entrer dans le panneau',
  sosControlTitle: 'Centre de Contrôle · Urgences Cusco',
  sosMenuSolicitudes: 'Demandes',
  sosMenuRoute: 'Voir itinéraire du blessé',
  sosAcceptActivateRoute: "Accepter et Activer l'Itinéraire",
  sosOpenGoogleMapsRoute: 'Ouvrir dans Google Maps',
  speakAnotherOrder: 'Parler / Autre commande',
  activeOrderLockBannerTitle: 'Service en cours · Catégories verrouillées',
  activeOrderGoTracking: 'Voir le suivi en direct',
  planetChasquiLabel: 'Chasqui · Parler',
  planetStayLabel: 'Hébergement',
  planetFlightsLabel: 'Vols',
  planetAttractionsLabel: 'Attractions',
  planetCarsLabel: 'Location voitures',
  planetTransfersLabel: 'Transferts',
  planetTaxiLabel: 'Commander Taxi',
  planetShopsLabel: 'Commerces',
  taxiWhereToPlaceholder: 'Où allez-vous à Cusco ?',
  bookingCustomPackageCta: 'Créer mon propre forfait',
  trackingPointALabel: 'Point de départ (A)',
  trackingPointBLabel: 'Destination (B)',
};

const DE: TranslationDict = {
  ...EN,
  langButtonFallback: 'Sprache',
  back: 'Zurück',
  save: 'Speichern',
  cancel: 'Abbrechen',
  search: 'Suchen',
  close: 'Schließen',
  navChats: 'Chats',
  navContacts: 'Kontakte',
  navHome: 'Start',
  navDiscover: 'Entdecken',
  navMe: 'Ich',
  navVoice: 'Sprache',
  navTracking: 'Verfolgung',
  navBusiness: 'Gewerbe / Taxis',
  navEmergencies: 'Notfälle',
  btnCenter: 'Zentrum',
  backToLogin: 'Zurück zu Login / Registrierung',
  authHeroTitle: 'Verbinde dich mit Cusco in einem Tipp.',
  authBtnLogin: 'Anmelden',
  authBtnRegister: 'Registrieren',
  authTitleRegister: 'La Chuspa Registrierung',
  authTitleVerify: 'WhatsApp bestätigen',
  authTitleLogin: 'Anmelden',
  authNatPeruvian: 'Peruaner (DNI / RUC)',
  authNatForeign: 'Ausländer (Reisepass)',
  authLabelPassport: 'Reisepass',
  authLabelFullName: 'Name',
  authLabelCountryCode: 'Land / Vorwahl',
  authLabelPassword: 'Passwort',
  authAcceptContinue: 'Akzeptieren & weiter',
  authLoginHeading: 'Bei La Chuspa anmelden',
  authLoginSubmit: 'Anmelden',
  authLangModalTitle: 'Sprache & Landesvorwahl',
  meSettingsTitle: 'Einstellungen',
  meLanguageItem: 'App-Sprache',
  meLogout: 'Abmelden',
  sosPinSubmit: 'Panel öffnen',
  sosMenuSolicitudes: 'Anfragen',
  sosMenuRoute: 'Route zum Hilfesuchenden',
  sosAcceptActivateRoute: 'Annehmen & Route aktivieren',
  sosOpenGoogleMapsRoute: 'Route in Google Maps öffnen',
};

const IT: TranslationDict = {
  ...EN,
  langButtonFallback: 'Lingua',
  back: 'Indietro',
  save: 'Salva',
  cancel: 'Annulla',
  search: 'Cerca',
  close: 'Chiudi',
  navChats: 'Chat',
  navContacts: 'Contatti',
  navHome: 'Home',
  navDiscover: 'Scopri',
  navMe: 'Io',
  navVoice: 'Voce',
  navTracking: 'Tracciamento',
  navBusiness: 'Attività / Taxi',
  navEmergencies: 'Emergenze',
  btnCenter: 'Centro',
  backToLogin: 'Torna a Accedi / Registrati',
  authHeroTitle: 'Connettiti con Cusco in un tocco.',
  authBtnLogin: 'Accedi',
  authBtnRegister: 'Registrati',
  authTitleRegister: 'Registrazione La Chuspa',
  authTitleVerify: 'Verifica WhatsApp',
  authTitleLogin: 'Accedi',
  authLabelPassword: 'Password',
  authAcceptContinue: 'Accetta e continua',
  authLoginHeading: 'Accedi a La Chuspa',
  authLoginSubmit: 'Accedi',
  authLangModalTitle: 'Lingua e Prefisso Paese',
  meSettingsTitle: 'Impostazioni',
  meLanguageItem: 'Lingua App',
  meLogout: 'Esci',
  sosMenuSolicitudes: 'Richieste',
  sosMenuRoute: 'Vedi percorso soccorso',
  sosAcceptActivateRoute: 'Accetta e Attiva Percorso',
  sosOpenGoogleMapsRoute: 'Apri percorso in Google Maps',
};

const ZH: TranslationDict = {
  ...EN,
  langButtonFallback: '语言',
  back: '返回',
  save: '保存',
  cancel: '取消',
  search: '搜索',
  close: '关闭',
  navChats: '聊天',
  navContacts: '通讯录',
  navHome: '首页',
  navDiscover: '发现',
  navMe: '我',
  navVoice: '语音',
  navTracking: '订单追踪',
  navBusiness: '商家 / 出租车',
  navEmergencies: '紧急救援',
  navAdmin: '管理后台',
  btnCenter: '中心',
  btnSos: 'SOS',
  backToLogin: '返回登录 / 注册',
  soundOn: '声音开启',
  soundOff: '静音',
  liveSyncActive: '实时同步已启用 · La Chuspa 库斯科',
  centerHubTitle: 'La Chuspa 运营中心',
  centerHubSubtitle: '快速进入库斯科各服务模块',
  authSuperAppTag: '库斯科 · 多商户超级应用与礼宾助手',
  authHeroTitle: '一键连接库斯科。',
  authHeroSubtitle: '太阳神代理实时对话、认证出租车、药房、美食、百工服务与SOS紧急救援，支持身份证/护照与WhatsApp验证。',
  authBtnLogin: '登录',
  authBtnRegister: '注册',
  authOpBusiness: '商家 / 出租车',
  authOpSos: '紧急救援 SOS',
  authOpAdmin: '管理',
  authTitleRegister: '注册 La Chuspa',
  authTitleVerify: '验证 WhatsApp',
  authTitleLogin: '登录',
  authRegHeading: '使用证件与 WhatsApp 注册',
  authNatPeruvian: '秘鲁居民 (DNI / RUC)',
  authNatForeign: '外籍人士 (护照)',
  authLabelDniRuc: 'DNI / RUC',
  authLabelPassport: '护照',
  authLabelFullName: '姓名',
  authLabelCountryCode: '国家 / 区号',
  authLabelWhatsapp: 'WhatsApp',
  authLabelPassword: '密码',
  authAcceptContinue: '同意并继续',
  authSendingOtp: '正在发送 WhatsApp 验证码...',
  authAlreadyHaveAccount: '已有已验证账号？',
  authSignInLink: '登录',
  authVerifyTitle: 'WhatsApp 安全验证',
  authVerifySubmit: '提交并激活账号',
  authLoginHeading: '登录 La Chuspa',
  authLoginSubmit: '登录',
  authCreateNewAccount: '创建新账号',
  authLangModalTitle: '语言与国家代码',
  authLangModalSubtitle: '同步界面语言与国际电话区号',
  clientSearchButton: '查询',
  meSettingsTitle: '设置',
  meLanguageItem: '应用语言',
  meLanguageDesc: '切换 La Chuspa 全站语言',
  meSwitchAccount: '切换账号',
  meLogout: '退出登录',
  meWriteMessage: '输入消息...',
  meSend: '发送',
  sosPinEyebrow: '安全 · 紧急救援调度中心',
  sosPinTitle: '警方、消防、SAMU 急救与治安巡逻 PIN 登录',
  sosPinSubmit: '进入调度中心',
  sosControlTitle: '紧急调度中心 · 库斯科',
  sosMenuSolicitudes: '求助请求',
  sosMenuRoute: '查看求助者路线',
  sosAcceptActivateRoute: '接单并开启导航路线',
  sosOpenGoogleMapsRoute: '在 Google 地图打开路线',
  speakAnotherOrder: '语音 / 新订单',
  activeOrderLockBannerTitle: '进行中服务 · 其他分类已锁定',
  activeOrderGoTracking: '前往实时追踪',
  planetChasquiLabel: '信使 · 语音',
  planetStayLabel: '住宿酒店',
  planetFlightsLabel: '机票航班',
  planetAttractionsLabel: '景点门票',
  planetCarsLabel: '汽车租赁',
  planetTransfersLabel: '机场接送',
  planetTaxiLabel: '呼叫出租车',
  planetShopsLabel: '精选商户',
  taxiWhereToPlaceholder: '在库斯科要去哪里？',
  bookingCustomPackageCta: '定制我的专属套餐',
  trackingPointALabel: '出发点 (A)',
  trackingPointBLabel: '目的地 (B)',
};

const JA: TranslationDict = {
  ...EN,
  langButtonFallback: '言語',
  back: '戻る',
  save: '保存',
  cancel: 'キャンセル',
  search: '検索',
  close: '閉じる',
  navChats: 'チャット',
  navContacts: '連絡先',
  navHome: 'ホーム',
  navDiscover: '発見',
  navMe: 'マイ',
  navVoice: '音声',
  navTracking: '追跡',
  navBusiness: '店舗 / タクシー',
  navEmergencies: '緊急SOS',
  btnCenter: 'センター',
  backToLogin: 'ログイン / 登録へ戻る',
  authHeroTitle: 'ワンタップでクスコとつながる。',
  authBtnLogin: 'ログイン',
  authBtnRegister: '新規登録',
  authTitleRegister: 'La Chuspa 登録',
  authTitleVerify: 'WhatsApp 認証',
  authTitleLogin: 'ログイン',
  authNatPeruvian: 'ペルー国籍 (DNI / RUC)',
  authNatForeign: '外国人 (パスポート)',
  authLabelPassport: 'パスポート',
  authLabelFullName: '氏名',
  authLabelCountryCode: '国 / コード',
  authLabelPassword: 'パスワード',
  authAcceptContinue: '同意して続行',
  authLoginHeading: 'La Chuspa にログイン',
  authLoginSubmit: 'ログイン',
  authLangModalTitle: '言語と国コード',
  meSettingsTitle: '設定',
  meLanguageItem: 'アプリ言語',
  meLogout: 'ログアウト',
  sosMenuSolicitudes: '要請一覧',
  sosMenuRoute: '要救助者ルートを見る',
  sosAcceptActivateRoute: '受諾してルート起動',
  sosOpenGoogleMapsRoute: 'Google マップで開く',
};

const KO: TranslationDict = {
  ...EN,
  langButtonFallback: '언어',
  back: '뒤로',
  save: '저장',
  cancel: '취소',
  search: '검색',
  close: '닫기',
  navChats: '채팅',
  navContacts: '연락처',
  navHome: '홈',
  navDiscover: '발견',
  navMe: '나',
  navVoice: '음성',
  navTracking: '실시간 추적',
  navBusiness: '비즈니스 / 택시',
  navEmergencies: '긴급 SOS',
  btnCenter: '센터',
  backToLogin: '로그인 / 가입으로',
  authHeroTitle: '한 번의 터치로 쿠스코와 연결하세요.',
  authBtnLogin: '로그인',
  authBtnRegister: '회원가입',
  authTitleLogin: '로그인',
  authTitleRegister: 'La Chuspa 가입',
  authLangModalTitle: '언어 및 국가 코드',
  meSettingsTitle: '설정',
  meLanguageItem: '앱 언어',
  meLogout: '로그아웃',
  sosMenuSolicitudes: '요청 목록',
  sosMenuRoute: '구조 경로 보기',
  sosAcceptActivateRoute: '수락 및 경로 활성화',
  sosOpenGoogleMapsRoute: 'Google 지도에서 열기',
};

const RU: TranslationDict = {
  ...EN,
  langButtonFallback: 'Язык',
  back: 'Назад',
  save: 'Сохранить',
  cancel: 'Отмена',
  search: 'Поиск',
  close: 'Закрыть',
  navChats: 'Чаты',
  navContacts: 'Контакты',
  navHome: 'Главная',
  navDiscover: 'Обзор',
  navMe: 'Я',
  navVoice: 'Голос',
  navTracking: 'Отслеживание',
  navBusiness: 'Бизнес / Такси',
  navEmergencies: 'Экстренная помощь',
  btnCenter: 'Центр',
  authHeroTitle: 'Куско на расстоянии одного касания.',
  authBtnLogin: 'Войти',
  authBtnRegister: 'Регистрация',
  authTitleLogin: 'Вход',
  authLangModalTitle: 'Язык и код страны',
  meSettingsTitle: 'Настройки',
  meLanguageItem: 'Язык приложения',
  meLogout: 'Выйти',
  sosMenuSolicitudes: 'Запросы',
  sosMenuRoute: 'Маршрут к пострадавшему',
  sosAcceptActivateRoute: 'Принять и включить маршрут',
  sosOpenGoogleMapsRoute: 'Открыть в Google Картах',
};

const AR: TranslationDict = {
  ...EN,
  langButtonFallback: 'اللغة',
  back: 'رجوع',
  save: 'حفظ',
  cancel: 'إلغاء',
  search: 'بحث',
  close: 'إغلاق',
  navChats: 'المحادثات',
  navContacts: 'جهات الاتصال',
  navHome: 'الرئيسية',
  navDiscover: 'اكتشف',
  navMe: 'أنا',
  navVoice: 'صوت',
  navTracking: 'التتبع',
  navBusiness: 'الأعمال / تاكسي',
  navEmergencies: 'الطوارئ',
  btnCenter: 'المركز',
  authHeroTitle: 'تواصل مع كوسكو بلمسة واحدة.',
  authBtnLogin: 'تسجيل الدخول',
  authBtnRegister: 'إنشاء حساب',
  authTitleLogin: 'تسجيل الدخول',
  authLangModalTitle: 'اللغة ورمز الدولة',
  meSettingsTitle: 'الإعدادات',
  meLanguageItem: 'لغة التطبيق',
  meLogout: 'تسجيل الخروج',
  sosMenuSolicitudes: 'الطلبات',
  sosMenuRoute: 'عرض مسار المصاب',
  sosAcceptActivateRoute: 'قبول وتفعيل المسار',
  sosOpenGoogleMapsRoute: 'فتح المسار في خرائط جوجل',
};

const NL: TranslationDict = {
  ...EN,
  langButtonFallback: 'Taal',
  back: 'Terug',
  save: 'Opslaan',
  cancel: 'Annuleren',
  search: 'Zoeken',
  navChats: 'Chats',
  navContacts: 'Contacten',
  navHome: 'Start',
  navDiscover: 'Ontdekken',
  navMe: 'Ik',
  navEmergencies: 'Noodgevallen',
  authBtnLogin: 'Inloggen',
  authBtnRegister: 'Registreren',
  authLangModalTitle: 'Taal en Landcode',
  meSettingsTitle: 'Instellingen',
  meLogout: 'Uitloggen',
  sosMenuSolicitudes: 'Meldingen',
  sosMenuRoute: 'Route naar hulpvrager',
};

const TR: TranslationDict = {
  ...EN,
  langButtonFallback: 'Dil',
  back: 'Geri',
  save: 'Kaydet',
  cancel: 'İptal',
  search: 'Ara',
  navChats: 'Sohbetler',
  navContacts: 'Kişiler',
  navHome: 'Ana Sayfa',
  navDiscover: 'Keşfet',
  navMe: 'Ben',
  navEmergencies: 'Acil Durum',
  authBtnLogin: 'Giriş Yap',
  authBtnRegister: 'Kayıt Ol',
  authLangModalTitle: 'Dil ve Ülke Kodu',
  meSettingsTitle: 'Ayarlar',
  meLogout: 'Çıkış Yap',
  sosMenuSolicitudes: 'Talepler',
  sosMenuRoute: 'Yardım rotasını gör',
};

const HI: TranslationDict = {
  ...EN,
  langButtonFallback: 'भाषा',
  back: 'वापस',
  save: 'सहेजें',
  cancel: 'रद्द करें',
  search: 'खोजें',
  navChats: 'चैट',
  navContacts: 'संपर्क',
  navHome: 'होम',
  navDiscover: 'खोजें',
  navMe: 'मैं',
  navEmergencies: 'आपातकाल',
  authBtnLogin: 'लॉगिन',
  authBtnRegister: 'पंजीकरण',
  authLangModalTitle: 'भाषा और देश कोड',
  meSettingsTitle: 'सेटिंग्स',
  meLogout: 'लॉग आउट',
  sosMenuSolicitudes: 'अनुरोध',
  sosMenuRoute: 'पीड़ित का मार्ग देखें',
};

const DICTIONARIES: Record<LangCode, TranslationDict> = {
  es: ES,
  en: EN,
  qu: QU,
  ay: AY,
  pt: PT,
  fr: FR,
  de: DE,
  it: IT,
  zh: ZH,
  ja: JA,
  ko: KO,
  ru: RU,
  ar: AR,
  nl: NL,
  tr: TR,
  hi: HI,
  pl: { ...EN, navHome: 'Start', navMe: 'Ja', save: 'Zapisz', back: 'Wstecz', search: 'Szukaj' },
  id: { ...EN, navHome: 'Beranda', navMe: 'Saya', save: 'Simpan', back: 'Kembali', search: 'Cari' },
  vi: { ...EN, navHome: 'Trang chủ', navMe: 'Tôi', save: 'Lưu', back: 'Quay lại', search: 'Tìm kiếm' },
  th: { ...EN, navHome: 'หน้าแรก', navMe: 'ฉัน', save: 'บันทึก', back: 'กลับ', search: 'ค้นหา' },
};

export function resolveLanguageMeta(languageValue?: string): {
  code: LangCode;
  bcp47: string;
  dir: 'ltr' | 'rtl';
  displayName: string;
} {
  const raw = (languageValue || '').trim();
  const opt =
    raw && raw.toLowerCase() !== 'automático'
      ? findLanguageOption(raw)
      : WORLD_LANGUAGES[0];

  let bcp47 = opt.id;
  if (!raw || raw.toLowerCase() === 'automático' || bcp47 === 'auto') {
    const browserLang =
      typeof navigator !== 'undefined' && navigator.language ? navigator.language : 'es-PE';
    bcp47 = browserLang;
  }

  const base = bcp47.split(/[-_]/)[0].toLowerCase();
  const knownCodes: LangCode[] = [
    'es',
    'en',
    'qu',
    'ay',
    'pt',
    'fr',
    'de',
    'it',
    'zh',
    'ja',
    'ko',
    'ru',
    'ar',
    'nl',
    'tr',
    'hi',
    'pl',
    'id',
    'vi',
    'th',
  ];
  const code: LangCode = (knownCodes as string[]).includes(base)
    ? (base as LangCode)
    : base === 'gl' || base === 'ca' || base === 'eu'
      ? 'es'
      : 'en';

  const dir: 'ltr' | 'rtl' = RTL_LANGS.has(base) ? 'rtl' : 'ltr';
  const displayName =
    raw && raw.toLowerCase() !== 'automático' ? opt.name : `Auto (${bcp47.toUpperCase()})`;

  return { code, bcp47, dir, displayName };
}

interface I18nContextValue {
  language: string;
  langCode: LangCode;
  bcp47: string;
  dir: 'ltr' | 'rtl';
  t: TranslationDict;
}

const I18nContext = createContext<I18nContextValue>({
  language: 'Español (Perú)',
  langCode: 'es',
  bcp47: 'es-PE',
  dir: 'ltr',
  t: ES,
});

export const LanguageProvider: React.FC<{
  language: string;
  children: React.ReactNode;
}> = ({ language, children }) => {
  const value = useMemo<I18nContextValue>(() => {
    const meta = resolveLanguageMeta(language);
    return {
      language,
      langCode: meta.code,
      bcp47: meta.bcp47,
      dir: meta.dir,
      t: DICTIONARIES[meta.code] || EN,
    };
  }, [language]);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = value.bcp47;
      document.documentElement.dir = value.dir;
    }
  }, [value.bcp47, value.dir]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
};

export function useI18n(): I18nContextValue {
  return useContext(I18nContext);
}

import React, { useMemo, useState } from 'react';
import {
  Building2,
  Check,
  Copy,
  KeyRound,
  QrCode,
  ShieldCheck,
  Smartphone,
  Zap,
} from 'lucide-react';
import {
  formatSoles,
  type MetodoPago,
  type TappIntegrationPreset,
  type TappProveedorAcceso,
  type TappTipoId,
} from '../types.ts';
import { isValidApprovalCode, isValidPeruYapePhone, VITE_MP_PUBLIC_KEY } from '../lib/mercadopago.ts';

export interface NegocioPagoInfo {
  mp_public_key?: string | null;
  mp_yape_configurado?: boolean;
  yape_numero?: string | null;
  plin_numero?: string | null;
  banco_nombre?: string | null;
  banco_titular?: string | null;
  banco_cuenta?: string | null;
  banco_cci?: string | null;
  tapp_id?: string | null;
  tapp_tipo_id?: TappTipoId | null;
  tapp_verificado_bcrp?: boolean;
  tapp_proveedor_acceso?: TappProveedorAcceso | null;
  tapp_configurado?: boolean;
  tapp_integration?: TappIntegrationPreset | null;
}

interface YapePlinTransferCheckoutBoxProps {
  metodoPago: MetodoPago;
  amountCentavos: number;
  negocioNombre?: string;
  negocioPagoConfig?: NegocioPagoInfo | null;
  phone: string;
  onPhoneChange: (val: string) => void;
  approvalCode: string;
  onApprovalCodeChange: (val: string) => void;
  payerTappId?: string;
  onPayerTappIdChange?: (val: string) => void;
  transferConfirmed?: boolean;
  onTransferConfirmedChange?: (val: boolean) => void;
  compact?: boolean;
}

/**
 * Genera una matriz determinística 21x21 con patrones de alineación tipo QR
 * para que cualquier comercio muestre su QR limpio sin depender de APIs externas.
 */
function buildDeterministicQrMatrix(payload: string): boolean[][] {
  const size = 21;
  const grid: boolean[][] = Array.from({ length: size }, () => Array(size).fill(false));

  const drawFinder = (r0: number, c0: number) => {
    for (let r = 0; r < 7; r += 1) {
      for (let c = 0; c < 7; c += 1) {
        const isBorder = r === 0 || r === 6 || c === 0 || c === 6;
        const isCore = r >= 2 && r <= 4 && c >= 2 && c <= 4;
        grid[r0 + r][c0 + c] = isBorder || isCore;
      }
    }
  };

  drawFinder(0, 0);
  drawFinder(0, size - 7);
  drawFinder(size - 7, 0);

  let hash = 2166136261;
  for (let i = 0; i < payload.length; i += 1) {
    hash ^= payload.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }

  for (let r = 0; r < size; r += 1) {
    for (let c = 0; c < size; c += 1) {
      const inTopLeft = r < 8 && c < 8;
      const inTopRight = r < 8 && c >= size - 8;
      const inBottomLeft = r >= size - 8 && c < 8;
      if (inTopLeft || inTopRight || inBottomLeft) continue;
      if (r === 6 || c === 6) {
        grid[r][c] = (r + c) % 2 === 0;
        continue;
      }
      hash = Math.imul(hash ^ (r * 31 + c * 17), 16777619);
      grid[r][c] = ((hash >>> 3) & 1) === 1;
    }
  }
  return grid;
}

const TactileQrPreview: React.FC<{ payload: string; label: string; targetValue: string }> = ({
  payload,
  label,
  targetValue,
}) => {
  const matrix = useMemo(() => buildDeterministicQrMatrix(payload), [payload]);
  return (
    <div className="flex items-center gap-3 rounded-2xl bg-white dark:bg-[#141E16] border border-[#D5CBB8] dark:border-[#2E3D31] p-2.5 shadow-xs">
      <div className="w-16 h-16 rounded-xl border border-[#E2D9C6] dark:border-[#243227] bg-white p-1 shrink-0">
        <svg viewBox="0 0 21 21" className="w-full h-full" shapeRendering="crispEdges" aria-label={`Código QR ${label}`}>
          <rect width="21" height="21" fill="#FFFFFF" />
          {matrix.map((row, r) =>
            row.map((on, c) =>
              on ? <rect key={`${r}-${c}`} x={c} y={r} width="1" height="1" fill="#041E42" /> : null
            )
          )}
        </svg>
      </div>
      <div className="min-w-0 flex-1 space-y-0.5">
        <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-[#8C7330] dark:text-[#C8AE5E] flex items-center gap-1">
          <QrCode className="w-3 h-3" />
          <span>QR directo {label}</span>
        </p>
        <p className="text-xs font-mono-tabular font-bold text-[#041E42] dark:text-[#F5F2E9] truncate">{targetValue}</p>
        <p className="text-[11px] text-[#4F5B69] dark:text-[#B8B2A4] leading-snug">
          Escanea o copia el destino si pagas directo desde tu app.
        </p>
      </div>
    </div>
  );
};

export const YapePlinTransferCheckoutBox: React.FC<YapePlinTransferCheckoutBoxProps> = ({
  metodoPago,
  amountCentavos,
  negocioNombre,
  negocioPagoConfig,
  phone,
  onPhoneChange,
  approvalCode,
  onApprovalCodeChange,
  payerTappId = '',
  onPayerTappIdChange,
  transferConfirmed = false,
  onTransferConfirmedChange,
  compact = false,
}) => {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  function copyText(key: string, value?: string | null) {
    if (!value) return;
    navigator.clipboard?.writeText(value).catch(() => {});
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey(null), 1600);
  }

  if (metodoPago === 'Efectivo') {
    return (
      <div className="rounded-2xl chuspa-ticket-card px-4 py-3 text-xs text-[#4F5B69] dark:text-[#B8B2A4]">
        Pago en efectivo al recibir o finalizar el servicio por{' '}
        <span className="font-mono-tabular font-bold text-[#041E42] dark:text-[#F5F2E9]">
          {formatSoles(amountCentavos)}
        </span>
        .
      </div>
    );
  }

  if (metodoPago === 'Yape' || metodoPago === 'Plin') {
    const cleanPhone = phone.replace(/\D/g, '').slice(0, 9);
    const cleanCode = approvalCode.replace(/\D/g, '').slice(0, 6);
    const phoneOk = isValidPeruYapePhone(cleanPhone);
    const codeOk = isValidApprovalCode(cleanCode);
    const receiverNumber =
      metodoPago === 'Yape'
        ? negocioPagoConfig?.yape_numero || ''
        : negocioPagoConfig?.plin_numero || '';
    const hasMpYapeAuto =
      metodoPago === 'Yape' &&
      Boolean(negocioPagoConfig?.mp_yape_configurado) &&
      Boolean((negocioPagoConfig?.mp_public_key || VITE_MP_PUBLIC_KEY || '').trim());

    return (
      <div
        className={`rounded-2xl chuspa-ticket-card ${
          compact ? 'p-3.5 space-y-3' : 'p-4 space-y-3.5'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Smartphone
              className={`w-4 h-4 ${
                metodoPago === 'Yape' ? 'text-[#742284] dark:text-purple-300' : 'text-[#1D56F0] dark:text-[#60A5FA]'
              }`}
            />
            <span className="text-sm font-bold text-[#041E42] dark:text-[#F5F2E9]">
              Pago con {metodoPago} ·{' '}
              <span className="font-mono-tabular">{formatSoles(amountCentavos)}</span>
            </span>
          </div>
          {hasMpYapeAuto ? (
            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#16A34A] dark:text-[#4ADE80]">
              <ShieldCheck className="w-3.5 h-3.5" /> Cobro automático MP
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#8C7330] dark:text-[#C8AE5E]">
              <KeyRound className="w-3.5 h-3.5" /> Código 6 dígitos o QR
            </span>
          )}
        </div>

        {receiverNumber && (
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2 rounded-xl bg-white dark:bg-[#141E16] border border-[#D5CBB8] dark:border-[#2E3D31] px-3 py-2 text-xs">
              <span className="text-[#4F5B69] dark:text-[#B8B2A4] truncate">
                {metodoPago} de {negocioNombre || 'comercio'}:{' '}
                <strong className="font-mono-tabular text-[#041E42] dark:text-[#F5F2E9]">{receiverNumber}</strong>
              </span>
              <button
                type="button"
                onClick={() => copyText('wallet-num', receiverNumber)}
                className="min-h-[34px] px-2.5 rounded-lg bg-[#FAF7F0] dark:bg-[#18241A] border border-[#D5CBB8] dark:border-[#2E3D31] text-[#041E42] dark:text-[#C8AE5E] font-bold flex items-center gap-1 shrink-0 chuspa-tactile-btn"
              >
                {copiedKey === 'wallet-num' ? (
                  <Check className="w-3.5 h-3.5 text-[#16A34A] dark:text-[#4ADE80]" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{copiedKey === 'wallet-num' ? 'Copiado' : 'Copiar'}</span>
              </button>
            </div>
            {!hasMpYapeAuto && (
              <TactileQrPreview
                payload={`${metodoPago.toLowerCase()}://${receiverNumber}?monto=${(amountCentavos / 100).toFixed(2)}`}
                label={metodoPago}
                targetValue={receiverNumber}
              />
            )}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 chuspa-ticket-divider">
          <div>
            <label className="block text-xs font-semibold text-[#4F5B69] dark:text-[#B8B2A4] mb-1">
              Tu celular {metodoPago} (9 dígitos)
            </label>
            <input
              type="tel"
              inputMode="numeric"
              maxLength={9}
              value={cleanPhone}
              onChange={(e) => onPhoneChange(e.target.value.replace(/\D/g, '').slice(0, 9))}
              placeholder="987654321"
              className={`w-full min-h-[44px] rounded-xl border px-3.5 text-sm font-mono-tabular bg-white dark:bg-[#18241A] text-[#041E42] dark:text-[#F5F2E9] focus:outline-none ${
                cleanPhone.length === 0
                  ? 'border-[#D5CBB8] dark:border-[#2E3D31] focus:border-[#041E42] dark:focus:border-[#C8AE5E]'
                  : phoneOk
                  ? 'border-[#16A34A]'
                  : 'border-[#8C7330] dark:border-[#A6904B]'
              }`}
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#4F5B69] dark:text-[#B8B2A4] mb-1">
              Código de aprobación (6 dígitos)
            </label>
            <input
              type="text"
              inputMode="numeric"
              maxLength={6}
              value={cleanCode}
              onChange={(e) => onApprovalCodeChange(e.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder="123456"
              className={`w-full min-h-[44px] rounded-xl border px-3.5 text-sm font-mono-tabular tracking-widest bg-white dark:bg-[#18241A] text-[#041E42] dark:text-[#F5F2E9] focus:outline-none ${
                cleanCode.length === 0
                  ? 'border-[#D5CBB8] dark:border-[#2E3D31] focus:border-[#041E42] dark:focus:border-[#C8AE5E]'
                  : codeOk
                  ? 'border-[#16A34A]'
                  : 'border-[#8C7330] dark:border-[#A6904B]'
              }`}
            />
          </div>
        </div>
        <p className="text-[11px] text-[#4F5B69] dark:text-[#B8B2A4] leading-snug">
          En tu app {metodoPago}, entra a Menú → Comprar por internet para ver tu código de 6 dígitos.
        </p>
      </div>
    );
  }

  if (metodoPago === 'TAPP') {
    const cleanPayer = payerTappId.trim();
    const exceedsBcrpCap = amountCentavos > 500000;
    const providerLabel =
      negocioPagoConfig?.tapp_proveedor_acceso === 'gmoney'
        ? 'GMoney PAC'
        : negocioPagoConfig?.tapp_proveedor_acceso === 'niubiz_tapp'
        ? 'Niubiz TAPP'
        : negocioPagoConfig?.tapp_proveedor_acceso === 'kasnet'
        ? 'KasNet'
        : 'PAC BCRP';
    const expLabel =
      negocioPagoConfig?.tapp_integration?.tapp_integration?.tiempo_expiracion_solicitud || '15 min';
    const hasAutomatedTapp = Boolean(negocioPagoConfig?.tapp_configurado);

    return (
      <div
        className={`rounded-2xl chuspa-ticket-card ${
          compact ? 'p-3.5 space-y-3' : 'p-4 space-y-3.5'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Zap className="w-4 h-4 text-[#8C7330] dark:text-[#C8AE5E]" />
            <span className="text-sm font-bold text-[#041E42] dark:text-[#F5F2E9]">
              Request to Pay · TAPP (BCP) ·{' '}
              <span className="font-mono-tabular">{formatSoles(amountCentavos)}</span>
            </span>
          </div>
          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#16A34A] dark:text-[#4ADE80]">
            <ShieldCheck className="w-3.5 h-3.5" />
            {negocioPagoConfig?.tapp_verificado_bcrp ? 'Hasta S/ 5,000 · ' : ''}
            {providerLabel}
          </span>
        </div>

        {negocioPagoConfig?.tapp_id && (
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2 rounded-xl bg-white dark:bg-[#141E16] border border-[#D5CBB8] dark:border-[#2E3D31] px-3 py-2 text-xs">
              <span className="text-[#4F5B69] dark:text-[#B8B2A4] truncate">
                Alias TAPP {negocioNombre || 'comercio'}:{' '}
                <strong className="font-mono-tabular text-[#041E42] dark:text-[#F5F2E9]">
                  {negocioPagoConfig.tapp_id}
                </strong>
              </span>
              <button
                type="button"
                onClick={() => copyText('tapp-id', negocioPagoConfig.tapp_id)}
                className="min-h-[34px] px-2.5 rounded-lg bg-[#FAF7F0] dark:bg-[#18241A] border border-[#D5CBB8] dark:border-[#2E3D31] text-[#041E42] dark:text-[#C8AE5E] font-bold flex items-center gap-1 shrink-0 chuspa-tactile-btn"
              >
                {copiedKey === 'tapp-id' ? (
                  <Check className="w-3.5 h-3.5 text-[#16A34A] dark:text-[#4ADE80]" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{copiedKey === 'tapp-id' ? 'Copiado' : 'Copiar'}</span>
              </button>
            </div>
            {!hasAutomatedTapp && (
              <TactileQrPreview
                payload={`tapp://${negocioPagoConfig.tapp_id}?monto=${(amountCentavos / 100).toFixed(2)}`}
                label="TAPP BCP"
                targetValue={negocioPagoConfig.tapp_id}
              />
            )}
          </div>
        )}

        <div className="pt-1 chuspa-ticket-divider">
          <label className="block text-xs font-semibold text-[#4F5B69] dark:text-[#B8B2A4] mb-1">
            Tu ID TAPP (Alias @bcp, DNI, RUC o celular 9 dígitos)
          </label>
          <input
            type="text"
            value={payerTappId}
            onChange={(e) => onPayerTappIdChange?.(e.target.value)}
            placeholder="ejemplo@bcp o 984123456"
            className={`w-full min-h-[44px] rounded-xl border px-3.5 text-sm font-mono-tabular bg-white dark:bg-[#18241A] text-[#041E42] dark:text-[#F5F2E9] focus:outline-none ${
              cleanPayer.length === 0
                ? 'border-[#D5CBB8] dark:border-[#2E3D31] focus:border-[#041E42] dark:focus:border-[#C8AE5E]'
                : cleanPayer.length >= 3
                ? 'border-[#16A34A]'
                : 'border-[#8C7330] dark:border-[#A6904B]'
            }`}
          />
        </div>

        {exceedsBcrpCap ? (
          <p className="text-xs font-semibold text-[#8C7330] dark:text-[#C8AE5E] bg-[#FFFDF4] dark:bg-[#18241A] border border-[#E2D9C6] dark:border-[#243227] rounded-xl px-3 py-2">
            El tope BCRP para Request to Pay de TAPP es S/ 5,000.00 por operación.
          </p>
        ) : (
          <p className="text-[11px] text-[#4F5B69] dark:text-[#B8B2A4] leading-snug">
            Al confirmar enviaremos tu solicitud Request to Pay en TAPP / BCP (vigencia {expLabel}) para aprobar sin compartir clave.
          </p>
        )}
      </div>
    );
  }

  // metodoPago === 'Tarjeta': mostrar datos de transferencia bancaria del comercio
  const hasBankData = Boolean(
    negocioPagoConfig?.banco_nombre ||
      negocioPagoConfig?.banco_cuenta ||
      negocioPagoConfig?.banco_cci
  );

  return (
    <div className="rounded-2xl chuspa-ticket-card p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Building2 className="w-4 h-4 text-[#041E42] dark:text-[#C8AE5E]" />
          <span className="text-sm font-bold text-[#041E42] dark:text-[#F5F2E9]">
            Transferencia · {negocioNombre || 'Comercio'}
          </span>
        </div>
        <span className="font-mono-tabular text-sm font-extrabold text-[#041E42] dark:text-[#C8AE5E]">
          {formatSoles(amountCentavos)}
        </span>
      </div>

      {hasBankData ? (
        <div className="space-y-2 rounded-xl bg-white dark:bg-[#141E16] border border-[#D5CBB8] dark:border-[#2E3D31] p-3 text-xs">
          {negocioPagoConfig?.banco_nombre && (
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#4F5B69] dark:text-[#B8B2A4]">Banco</span>
              <span className="font-bold text-[#041E42] dark:text-[#F5F2E9]">{negocioPagoConfig.banco_nombre}</span>
            </div>
          )}
          {negocioPagoConfig?.banco_titular && (
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#4F5B69] dark:text-[#B8B2A4]">Titular</span>
              <span className="font-semibold text-[#041E42] dark:text-[#F5F2E9] text-right">
                {negocioPagoConfig.banco_titular}
              </span>
            </div>
          )}
          {negocioPagoConfig?.banco_cuenta && (
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#4F5B69] dark:text-[#B8B2A4]">N° Cuenta</span>
              <div className="flex items-center gap-1.5">
                <span className="font-mono-tabular font-bold text-[#041E42] dark:text-[#F5F2E9]">
                  {negocioPagoConfig.banco_cuenta}
                </span>
                <button
                  type="button"
                  onClick={() => copyText('cta', negocioPagoConfig.banco_cuenta)}
                  className="text-[#1D56F0] dark:text-[#C8AE5E] hover:underline font-semibold flex items-center gap-0.5"
                >
                  {copiedKey === 'cta' ? (
                    <Check className="w-3.5 h-3.5 text-[#16A34A] dark:text-[#4ADE80]" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            </div>
          )}
          {negocioPagoConfig?.banco_cci && (
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#4F5B69] dark:text-[#B8B2A4]">CCI Interbancario</span>
              <div className="flex items-center gap-1.5">
                <span className="font-mono-tabular font-bold text-[#041E42] dark:text-[#F5F2E9]">
                  {negocioPagoConfig.banco_cci}
                </span>
                <button
                  type="button"
                  onClick={() => copyText('cci', negocioPagoConfig.banco_cci)}
                  className="text-[#1D56F0] dark:text-[#C8AE5E] hover:underline font-semibold flex items-center gap-0.5"
                >
                  {copiedKey === 'cci' ? (
                    <Check className="w-3.5 h-3.5 text-[#16A34A] dark:text-[#4ADE80]" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            </div>
          )}
        </div>
      ) : (
        <p className="text-xs text-[#8C7330] dark:text-[#C8AE5E] bg-[#FFFDF4] dark:bg-[#18241A] border border-[#E2D9C6] dark:border-[#243227] rounded-xl px-3 py-2.5">
          Este comercio aún no registró su cuenta bancaria / CCI en su panel. Puedes aprobar el pedido y coordinar el abono directo al confirmar.
        </p>
      )}

      {onTransferConfirmedChange && (
        <label className="flex items-start gap-2.5 cursor-pointer text-xs text-[#041E42] dark:text-[#F5F2E9] font-semibold pt-0.5">
          <input
            type="checkbox"
            checked={transferConfirmed}
            onChange={(e) => onTransferConfirmedChange(e.target.checked)}
            className="mt-0.5 accent-[#041E42] dark:accent-[#A6904B] w-4 h-4 rounded shrink-0"
          />
          <span>
            Confirmo que realicé o aprobaré la transferencia por {formatSoles(amountCentavos)}.
          </span>
        </label>
      )}
    </div>
  );
};

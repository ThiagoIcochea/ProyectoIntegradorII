import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Button, Card, Input, SkeletonCard } from '@/components/ui';
import { useThemedStyles } from '@/hooks/use-themed-styles';
import { b2bService } from '@/services/b2b.service';
import { apiError } from '@/services/api';
import { storage } from '@/services/storage';

/**
 * Credenciales de correo (Resend) y Cloudinary del panel admin.
 * Backend: /api/config/integraciones. Los secretos llegan enmascarados y un campo
 * vacío significa "conservar el valor actual". Guardar pide MFA de ADMIN_ACTION.
 */
type Origen = 'BD' | 'ENTORNO' | 'SIN_CONFIGURAR';
type Campo = { clave: string; etiqueta: string; secreto: boolean; opcional: boolean; origen: Origen; valor: string };
type Grupo = { configurado: boolean; campos: Campo[]; remitentePorDefecto?: string };
type GrupoId = 'email' | 'cloudinary';
type Feedback = { tipo: 'ok' | 'error'; texto: string } | null;

const META: Record<GrupoId, { titulo: string; proveedor: string; descripcion: string; icono: keyof typeof Ionicons.glyphMap; endpoint: 'correo' | 'cloudinary'; prueba: string }> = {
  email: { titulo: 'Correo transaccional', proveedor: 'Resend', descripcion: 'Códigos MFA, confirmaciones, reclamos y alertas.', icono: 'mail-outline', endpoint: 'correo', prueba: 'Enviarme una prueba' },
  cloudinary: { titulo: 'Archivos e imágenes', proveedor: 'Cloudinary', descripcion: 'Fotos de producto, comprobantes, evidencias y perfiles.', icono: 'cloud-outline', endpoint: 'cloudinary', prueba: 'Probar conexión' },
};
const ORIGEN: Record<Origen, string> = { BD: 'Panel', ENTORNO: 'Render', SIN_CONFIGURAR: 'Sin configurar' };

const draftDe = (g: Grupo | null, revealed?: Record<string, string> | null) => Object.fromEntries((g?.campos || []).map(c => [c.clave, c.secreto ? (revealed?.[c.clave] ?? '') : c.valor || ''])) as Record<string, string>;
const cambiosDe = (g: Grupo | null, draft: Record<string, string>, revealed?: Record<string, string> | null) => {
  const body: Record<string, string> = {};
  for (const c of g?.campos || []) {
    const v = (draft[c.clave] || '').trim();
    if (!v || (!c.secreto && v === c.valor) || (c.secreto && revealed && v === (revealed[c.clave] ?? ''))) continue;
    body[c.clave] = v;
  }
  return body;
};

export function AdminCredentials({ requestMfa }: { requestMfa: () => Promise<string | null> }) {
  const styles = useStyles();
  const [data, setData] = useState<Record<GrupoId, Grupo> | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<GrupoId, Record<string, string>>>({ email: {}, cloudinary: {} });
  const [busy, setBusy] = useState<{ id: GrupoId; accion: 'save' | 'test' } | null>(null);
  const [feedback, setFeedback] = useState<Record<GrupoId, Feedback>>({ email: null, cloudinary: null });
  const [revealed, setRevealed] = useState<Record<string, string> | null>(null);
  const [revealing, setRevealing] = useState(false);

  const cargar = useCallback(async () => {
    setLoading(true); setLoadError(null);
    try {
      const res = await b2bService.integrationCredentials();
      setData(res); setRevealed(null);
      setDrafts({ email: draftDe(res?.email), cloudinary: draftDe(res?.cloudinary) });
    } catch (e) { setLoadError(apiError(e, 'No se pudo cargar la configuración de correo y archivos.')); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void cargar(); }, [cargar]);

  const setFb = (id: GrupoId, fb: Feedback) => setFeedback(f => ({ ...f, [id]: fb }));

  const guardar = async (id: GrupoId) => {
    const body = cambiosDe(data?.[id] || null, drafts[id], revealed);
    if (!Object.keys(body).length) return;
    setFb(id, null);
    const token = await requestMfa();
    if (!token) return;
    setBusy({ id, accion: 'save' });
    try {
      const res = await b2bService.updateIntegrationCredentials(META[id].endpoint, body, token);
      await storage.clearMfaAction();
      setFb(id, { tipo: 'ok', texto: res?.message || 'Cambios guardados.' });
      const fresh = await b2bService.integrationCredentials();
      setData(fresh); setRevealed(null);
      setDrafts({ email: draftDe(fresh?.email), cloudinary: draftDe(fresh?.cloudinary) });
    } catch (e) {
      await storage.clearMfaAction();
      setFb(id, { tipo: 'error', texto: apiError(e, 'No se pudo guardar.') });
    } finally { setBusy(null); }
  };

  /** Trae los secretos completos (MFA). Quedan tapados en los campos hasta tocar el ojo. */
  const revelar = async () => {
    if (revealed) { setRevealed(null); setDrafts(d => ({ email: { ...draftDe(data?.email || null), ...cambiosDe(data?.email || null, d.email) }, cloudinary: { ...draftDe(data?.cloudinary || null), ...cambiosDe(data?.cloudinary || null, d.cloudinary) } })); return; }
    const token = await requestMfa();
    if (!token) return;
    setRevealing(true);
    try {
      const valores = await b2bService.revealIntegrationCredentials(token);
      await storage.clearMfaAction();
      setRevealed(valores || {});
      setDrafts(d => {
        const fill = (g: Grupo | null, draft: Record<string, string>) => ({ ...draft, ...Object.fromEntries((g?.campos || []).filter(c => c.secreto && !(draft[c.clave] || '').trim()).map(c => [c.clave, valores?.[c.clave] ?? ''])) });
        return { email: fill(data?.email || null, d.email), cloudinary: fill(data?.cloudinary || null, d.cloudinary) };
      });
    } catch (e) {
      await storage.clearMfaAction();
      setLoadError(apiError(e, 'No se pudieron mostrar los valores.'));
    } finally { setRevealing(false); }
  };

  const probar = async (id: GrupoId) => {
    setFb(id, null); setBusy({ id, accion: 'test' });
    try { const res = await b2bService.testIntegrationCredentials(META[id].endpoint); setFb(id, { tipo: 'ok', texto: res?.message || 'Conexión correcta.' }); }
    catch (e) { setFb(id, { tipo: 'error', texto: apiError(e, 'La conexión falló.') }); }
    finally { setBusy(null); }
  };

  return <View style={styles.wrap}>
    <Text style={styles.heading}>Correo y archivos</Text>
    <Text style={styles.lead}>Se guardan en la base de datos y aplican al instante. Sin valor en el panel, el backend usa la variable de entorno de Render.</Text>
    {!loading && data ? <Button title={revealed ? 'Volver a ocultar valores' : 'Ver valores actuales (MFA)'} variant="secondary" onPress={() => void revelar()} loading={revealing} /> : null}
    {revealed ? <Text style={styles.revealed}>Valores cargados y tapados: toca el ojo de cada campo para verlos.</Text> : null}
    {loadError ? <Card style={styles.errorCard}><Text style={styles.errorText}>{loadError}</Text><Button title="Reintentar" variant="secondary" onPress={() => void cargar()} /></Card> : null}
    {loading ? <><SkeletonCard /><SkeletonCard /></> : (['email', 'cloudinary'] as GrupoId[]).map(id => {
      const g = data?.[id]; const meta = META[id]; if (!g) return null;
      const dirty = Object.keys(cambiosDe(g, drafts[id], revealed)).length > 0;
      const fb = feedback[id];
      const saving = busy?.id === id && busy.accion === 'save'; const testing = busy?.id === id && busy.accion === 'test';
      return <Card key={id}>
        <View style={styles.head}>
          <View style={[styles.mark, id === 'cloudinary' && styles.markAlt]}><Ionicons name={meta.icono} size={20} color={id === 'cloudinary' ? styles.markAltIcon.color : styles.markIcon.color} /></View>
          <View style={styles.headText}><Text style={styles.name}>{meta.titulo}</Text><Text style={styles.detail}>{meta.proveedor}</Text></View>
          <Text style={[styles.pill, !g.configurado && styles.pillWarn]}>{g.configurado ? 'Operativo' : 'Incompleto'}</Text>
        </View>
        <Text style={styles.detail}>{meta.descripcion}</Text>
        {g.campos.map(c => <View key={c.clave}>
          <Text style={[styles.origin, c.origen === 'BD' ? styles.originBd : c.origen === 'ENTORNO' ? styles.originEnv : styles.originNone]}>● {ORIGEN[c.origen]}</Text>
          <Input
            label={c.opcional ? `${c.etiqueta} (opcional)` : c.etiqueta}
            value={drafts[id][c.clave] || ''}
            onChangeText={v => setDrafts(d => ({ ...d, [id]: { ...d[id], [c.clave]: v } }))}
            placeholder={c.secreto ? (c.valor || 'Pega el valor') : c.clave === 'RESEND_FROM' ? (g.remitentePorDefecto || 'Nombre <correo@dominio.com>') : 'Ingresa el valor'}
            secureTextEntry={c.secreto}
            autoCapitalize="none"
            autoCorrect={false}
            editable={!saving}
          />
        </View>)}
        {g.campos.some(c => c.secreto && c.valor) && !revealed ? <Text style={styles.hint}>Los secretos están tapados. Vacío conserva la clave actual.</Text> : null}
        {fb ? <Text accessibilityLiveRegion="polite" style={[styles.feedback, fb.tipo === 'error' && styles.feedbackError]}>{fb.texto}</Text> : null}
        <Button title={saving ? 'Verificando…' : 'Guardar'} onPress={() => void guardar(id)} loading={saving} disabled={!dirty || !!busy} />
        <Button title={meta.prueba} variant="secondary" onPress={() => void probar(id)} loading={testing} disabled={!g.configurado || !!busy} />
        {dirty ? <Button title="Descartar cambios" variant="secondary" onPress={() => { setDrafts(d => ({ ...d, [id]: draftDe(g, revealed) })); setFb(id, null); }} disabled={saving} /> : null}
        <Text style={styles.hint}>{id === 'email' ? 'Al guardar se envía un correo de prueba a tu cuenta con la clave nueva; si Resend lo rechaza, no se aplica.' : 'Al guardar se verifica la cuenta con Cloudinary; si falla, no se aplica.'}</Text>
      </Card>;
    })}
    <Text style={[styles.heading, styles.headingSpaced]}>Variables del sistema</Text>
  </View>;
}

const useStyles = () => useThemedStyles(c => StyleSheet.create({
  wrap: { gap: 12 },
  heading: { fontSize: 18, fontWeight: '800', color: c.text },
  headingSpaced: { marginTop: 8 },
  lead: { color: c.muted, lineHeight: 20 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  headText: { flex: 1, minWidth: 0 },
  mark: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(59,130,246,0.14)' },
  markAlt: { backgroundColor: 'rgba(56,189,248,0.14)' },
  markIcon: { color: c.accent },
  markAltIcon: { color: c.info },
  name: { fontSize: 16, fontWeight: '800', color: c.text },
  detail: { color: c.muted, lineHeight: 20 },
  pill: { paddingVertical: 4, paddingHorizontal: 10, borderRadius: 999, overflow: 'hidden', backgroundColor: 'rgba(34,197,94,0.14)', color: c.successText, fontSize: 12, fontWeight: '700' },
  pillWarn: { backgroundColor: 'rgba(245,158,11,0.14)', color: c.warningText },
  origin: { position: 'absolute', right: 0, top: 2, zIndex: 1, fontSize: 11, fontWeight: '700' },
  originBd: { color: c.successText },
  originEnv: { color: c.accent },
  originNone: { color: c.warningText },
  hint: { color: c.muted, fontSize: 12, lineHeight: 17 },
  feedback: { padding: 10, borderRadius: 10, backgroundColor: 'rgba(34,197,94,0.1)', color: c.successText, lineHeight: 19, overflow: 'hidden' },
  feedbackError: { backgroundColor: 'rgba(239,68,68,0.1)', color: c.dangerText },
  revealed: { padding: 10, borderRadius: 10, backgroundColor: 'rgba(245,158,11,0.1)', color: c.warningText, lineHeight: 19, overflow: 'hidden' },
  errorCard: { borderColor: c.danger },
  errorText: { color: c.dangerText },
}));

import { type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View, type ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { spacing, paletteFor } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useThemedStyles } from '@/hooks/use-themed-styles';
import { normalizeEstado } from '@/utils/solicitud';

export type Tone = 'success' | 'warning' | 'danger' | 'info' | 'neutral';

const SUCCESS = ['ACTIVO', 'ACTIVA', 'OK', 'APROBADO', 'APROBADA', 'PAGADA', 'ENTREGADA', 'COMPLETADA', 'CONFIRMADA', 'ACEPTADA', 'PEDIDO_APROBADO', 'RESUELTO', 'CONECTADO', 'EXITOSO'];
const WARNING = ['PENDIENTE', 'VALIDANDO', 'PAGO_PENDIENTE', 'PAGO_VALIDANDO', 'COTIZADA', 'CREADA', 'ESPERANDO_ENVIO', 'ABIERTO', 'EN_REVISION', 'SIN_PROBAR', 'POR_VALIDAR'];
const DANGER = ['INACTIVO', 'INACTIVA', 'SUSPENDIDO', 'BLOQUEADO', 'RECHAZADO', 'RECHAZADA', 'CANCELADA', 'NO_ENTREGADA', 'PEDIDO_RECHAZADO', 'ERROR', 'FALLIDO', 'VENCIDA', 'EN_RECLAMO'];
const INFO = ['EN_PREPARACION', 'EN_CAMINO'];

export function toneFor(value: unknown): Tone {
  const e = normalizeEstado(value);
  if (SUCCESS.includes(e)) return 'success';
  if (WARNING.includes(e)) return 'warning';
  if (DANGER.includes(e)) return 'danger';
  if (INFO.includes(e)) return 'info';
  return 'neutral';
}

export function useTones() {
  const { theme } = useTheme();
  const c = paletteFor(theme);
  return {
    success: { fg: c.successText, bg: theme === 'dark' ? 'rgba(34,197,94,.14)' : 'rgba(34,197,94,.12)' },
    warning: { fg: c.warningText, bg: theme === 'dark' ? 'rgba(245,158,11,.15)' : 'rgba(245,158,11,.14)' },
    danger: { fg: c.dangerText, bg: theme === 'dark' ? 'rgba(244,63,94,.15)' : 'rgba(244,63,94,.11)' },
    info: { fg: c.infoText, bg: theme === 'dark' ? 'rgba(56,189,248,.15)' : 'rgba(56,189,248,.14)' },
    neutral: { fg: c.textSoft, bg: c.surfaceSoft },
  } as Record<Tone, { fg: string; bg: string }>;
}

/** Chip de estado: punto + texto, nunca solo color. */
export function StatusChip({ label, tone, estado }: { label?: string; tone?: Tone; estado?: unknown }) {
  const tones = useTones();
  const t = tones[tone || toneFor(estado ?? label)];
  const text = label ?? String(estado ?? '—').replace(/_/g, ' ').toLowerCase().replace(/^./, s => s.toUpperCase());
  return <View style={[chip.base, { backgroundColor: t.bg }]} accessibilityLabel={`Estado: ${text}`}>
    <View style={[chip.dot, { backgroundColor: t.fg }]} />
    <Text style={[chip.text, { color: t.fg }]} numberOfLines={1}>{text}</Text>
  </View>;
}
const chip = StyleSheet.create({
  base: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, alignSelf: 'flex-start', maxWidth: 180 },
  dot: { width: 6, height: 6, borderRadius: 3 },
  text: { fontSize: 12, fontWeight: '800' },
});

export type Meta = { icon?: keyof typeof Ionicons.glyphMap; label?: string; value: ReactNode };

/** Tarjeta de entidad: avatar, título, subtítulo, estado, metadatos y acciones. */
export function EntityCard({ title, subtitle, initials, icon, status, meta, amount, children, onPress, selected, style }: {
  title: string; subtitle?: string; initials?: string; icon?: keyof typeof Ionicons.glyphMap; status?: ReactNode;
  meta?: Meta[]; amount?: string; children?: ReactNode; onPress?: () => void; selected?: boolean; style?: ViewStyle;
}) {
  const s = useStyles();
  const { theme } = useTheme();
  const c = paletteFor(theme);
  const body = <View style={[s.card, selected && s.cardSelected, style]}>
    <View style={s.top}>
      {initials || icon ? <View style={s.avatar}>{icon ? <Ionicons name={icon} size={18} color={c.accent} /> : <Text style={s.avatarText}>{(initials || '?').slice(0, 2).toUpperCase()}</Text>}</View> : null}
      <View style={s.titles}>
        <Text style={s.title} numberOfLines={2}>{title}</Text>
        {subtitle ? <Text style={s.subtitle} numberOfLines={1}>{subtitle}</Text> : null}
      </View>
      {status ? <View style={s.status}>{status}</View> : null}
    </View>
    {meta && meta.length ? <View style={s.metaGrid}>
      {meta.filter(m => m.value !== undefined && m.value !== null && m.value !== '').map((m, i) => <View key={i} style={s.metaItem}>
        {m.icon ? <Ionicons name={m.icon} size={14} color={c.muted} /> : null}
        {m.label ? <Text style={s.metaLabel}>{m.label}</Text> : null}
        <Text style={s.metaValue} numberOfLines={2}>{m.value}</Text>
      </View>)}
    </View> : null}
    {amount ? <Text style={s.amount}>{amount}</Text> : null}
    {children ? <View style={s.children}>{children}</View> : null}
  </View>;
  if (!onPress) return body;
  return <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => [pressed && { opacity: 0.92, transform: [{ scale: 0.99 }] }]}>{body}</Pressable>;
}

/** Fila de KPIs compactos. */
export function StatRow({ items }: { items: { label: string; value: number | string; tone?: Tone }[] }) {
  const s = useStyles();
  const tones = useTones();
  return <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.statRow}>
    {items.map(it => <View key={it.label} style={s.stat}>
      <View style={[s.statBar, { backgroundColor: tones[it.tone || 'neutral'].fg }]} />
      <Text style={s.statValue}>{it.value}</Text>
      <Text style={s.statLabel} numberOfLines={1}>{it.label}</Text>
    </View>)}
  </ScrollView>;
}

/** Búsqueda con icono y botón de limpiar. */
export function SearchBar({ value, onChangeText, placeholder }: { value: string; onChangeText: (v: string) => void; placeholder?: string }) {
  const s = useStyles();
  const { theme } = useTheme();
  const c = paletteFor(theme);
  return <View style={s.search}>
    <Ionicons name="search" size={17} color={c.muted} />
    <TextInput value={value} onChangeText={onChangeText} placeholder={placeholder || 'Buscar'} placeholderTextColor={c.muted} style={s.searchInput} autoCapitalize="none" autoCorrect={false} returnKeyType="search" />
    {value ? <Pressable onPress={() => onChangeText('')} hitSlop={10} accessibilityLabel="Limpiar búsqueda"><Ionicons name="close-circle" size={18} color={c.muted} /></Pressable> : null}
  </View>;
}

/** Filtros tipo píldora con contador opcional. */
export function FilterChips<T extends string>({ options, value, onChange }: { options: { key: T; label: string; count?: number }[]; value: T; onChange: (v: T) => void }) {
  const s = useStyles();
  return <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.filters}>
    {options.map(o => {
      const on = o.key === value;
      return <Pressable key={o.key} onPress={() => onChange(o.key)} accessibilityRole="tab" accessibilityState={{ selected: on }} style={({ pressed }) => [s.filter, on && s.filterOn, pressed && { transform: [{ scale: 0.97 }] }]}>
        <Text style={[s.filterText, on && s.filterTextOn]}>{o.label}</Text>
        {o.count !== undefined ? <View style={[s.count, on && s.countOn]}><Text style={[s.countText, on && s.filterTextOn]}>{o.count}</Text></View> : null}
      </Pressable>;
    })}
  </ScrollView>;
}

/** Aviso de que el registro ya no admite acciones. */
export function ResolvedNote({ title, detail, tone = 'neutral' }: { title: string; detail?: string; tone?: Tone }) {
  const s = useStyles();
  const tones = useTones();
  return <View style={[s.note, { borderLeftColor: tones[tone].fg }]}>
    <Text style={s.noteTitle}>{title}</Text>
    {detail ? <Text style={s.noteDetail}>{detail}</Text> : null}
  </View>;
}

/** Encabezado de sección dentro de una lista. */
export function SectionIntro({ title, detail, right }: { title: string; detail?: string; right?: ReactNode }) {
  const s = useStyles();
  return <View style={s.intro}>
    <View style={{ flex: 1 }}>
      <Text style={s.introTitle}>{title}</Text>
      {detail ? <Text style={s.introDetail}>{detail}</Text> : null}
    </View>
    {right}
  </View>;
}

export const matches = (q: string, ...fields: unknown[]) => {
  const t = q.trim().toLowerCase();
  if (!t) return true;
  return fields.filter(Boolean).join(' ').toLowerCase().includes(t);
};

export const money = (v: unknown) => {
  const n = Number(v);
  if (v == null || !isFinite(n)) return '—';
  return 'S/ ' + n.toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
};

export const dateShort = (v: unknown) => {
  if (!v) return '';
  const d = new Date(String(v));
  return isNaN(d.getTime()) ? '' : d.toLocaleDateString('es-PE', { day: '2-digit', month: 'short', year: 'numeric' });
};

const useStyles = () => useThemedStyles(c => StyleSheet.create({
  card: { backgroundColor: c.surfaceRaised, borderRadius: 16, borderWidth: 1, borderColor: c.border, padding: spacing.md, gap: 12 },
  cardSelected: { borderColor: c.primary, borderWidth: 2 },
  top: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  avatar: { width: 40, height: 40, borderRadius: 12, backgroundColor: c.surfaceSoft, borderWidth: 1, borderColor: c.borderSoft, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: c.accent, fontWeight: '900', fontSize: 15 },
  titles: { flex: 1, minWidth: 0 },
  title: { color: c.text, fontSize: 16, fontWeight: '800' },
  subtitle: { color: c.muted, fontSize: 13, marginTop: 2 },
  status: { marginLeft: 'auto' },
  metaGrid: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 16, rowGap: 6 },
  metaItem: { flexDirection: 'row', alignItems: 'center', gap: 5, maxWidth: '100%' },
  metaLabel: { color: c.muted, fontSize: 12.5 },
  metaValue: { color: c.textSoft, fontSize: 13, fontWeight: '600', flexShrink: 1 },
  amount: { color: c.text, fontSize: 19, fontWeight: '900', fontVariant: ['tabular-nums'] },
  children: { gap: 8 },
  statRow: { gap: 10, paddingVertical: 2 },
  stat: { minWidth: 104, backgroundColor: c.surfaceRaised, borderRadius: 14, borderWidth: 1, borderColor: c.border, paddingVertical: 10, paddingHorizontal: 12, overflow: 'hidden' },
  statBar: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 3 },
  statValue: { color: c.text, fontSize: 22, fontWeight: '900', fontVariant: ['tabular-nums'] },
  statLabel: { color: c.muted, fontSize: 12, fontWeight: '700', marginTop: 2 },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: c.surface, borderRadius: 14, borderWidth: 1, borderColor: c.border, paddingHorizontal: 12, height: 46 },
  searchInput: { flex: 1, color: c.text, fontSize: 15, paddingVertical: 0 },
  filters: { gap: 8, paddingVertical: 2 },
  filter: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, height: 36, borderRadius: 18, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface },
  filterOn: { backgroundColor: c.primary, borderColor: c.primary },
  filterText: { color: c.textSoft, fontWeight: '700', fontSize: 13 },
  filterTextOn: { color: '#fff' },
  count: { minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 5, alignItems: 'center', justifyContent: 'center', backgroundColor: c.surfaceSoft },
  countOn: { backgroundColor: 'rgba(255,255,255,.22)' },
  countText: { color: c.muted, fontSize: 11, fontWeight: '800' },
  note: { borderLeftWidth: 3, borderRadius: 10, backgroundColor: c.surfaceSoft, paddingVertical: 10, paddingHorizontal: 12, gap: 2 },
  noteTitle: { color: c.text, fontWeight: '800', fontSize: 14 },
  noteDetail: { color: c.muted, fontSize: 13 },
  intro: { flexDirection: 'row', alignItems: 'flex-end', gap: 12 },
  introTitle: { color: c.text, fontSize: 22, fontWeight: '900' },
  introDetail: { color: c.muted, fontSize: 13.5, marginTop: 2 },
}));

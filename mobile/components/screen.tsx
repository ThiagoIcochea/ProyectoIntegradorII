import { useEffect, useRef, type ReactNode } from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, View, type ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { spacing, paletteFor } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useThemedStyles } from '@/hooks/use-themed-styles';

export const goBack = (fallback = '/(tabs)') => (router.canGoBack() ? router.back() : router.replace(fallback as never));

/** Cabecera de pantalla: flecha de regreso siempre visible, título y acción opcional. */
export function ScreenHeader({ title, subtitle, onBack, right, fallback }: { title: string; subtitle?: string; onBack?: () => void; right?: ReactNode; fallback?: string }) {
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const { theme } = useTheme();
  const c = paletteFor(theme);
  return <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
    <Pressable onPress={onBack || (() => goBack(fallback))} hitSlop={10} accessibilityRole="button" accessibilityLabel="Regresar"
      style={({ pressed }) => [styles.back, pressed && styles.pressed]}>
      <Ionicons name="arrow-back" size={22} color={c.text} />
    </Pressable>
    <View style={styles.headerText}>
      <Text style={styles.title} numberOfLines={1}>{title}</Text>
      {subtitle ? <Text style={styles.subtitle} numberOfLines={1}>{subtitle}</Text> : null}
    </View>
    {right ? <View>{right}</View> : null}
  </View>;
}

const STEPS = ['Productos', 'Proveedores', 'Cotización', 'Pago'];

/** Progreso del flujo de compra RFQ. */
export function FlowSteps({ step }: { step: 0 | 1 | 2 | 3 }) {
  const styles = useStyles();
  const { theme } = useTheme();
  const c = paletteFor(theme);
  return <View style={styles.steps} accessibilityRole="progressbar" accessibilityLabel={`Paso ${step + 1} de ${STEPS.length}: ${STEPS[step]}`}>
    {STEPS.map((label, i) => {
      const done = i < step, current = i === step;
      return <View key={label} style={styles.step}>
        <View style={[styles.dot, done && { backgroundColor: c.viz2, borderColor: c.viz2 }, current && { borderColor: c.primary, backgroundColor: c.primary }]}>
          {done ? <Ionicons name="checkmark" size={12} color="#fff" /> : <Text style={[styles.dotText, current && { color: '#fff' }]}>{i + 1}</Text>}
        </View>
        <Text style={[styles.stepLabel, (current || done) && styles.stepLabelOn]} numberOfLines={1}>{label}</Text>
        {i < STEPS.length - 1 ? <View style={[styles.line, done && { backgroundColor: c.viz2 }]} /> : null}
      </View>;
    })}
  </View>;
}

/** Barra inferior fija respetando el área segura (gestos / botones del sistema). */
export function BottomBar({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  return <View style={[styles.bottom, { paddingBottom: Math.max(insets.bottom, 12) }, style]}>{children}</View>;
}

/** Entrada sutil (fade + desplazamiento) con retraso escalonado. */
export function FadeIn({ index = 0, children, style }: { index?: number; children: ReactNode; style?: ViewStyle }) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(v, { toValue: 1, duration: 260, delay: Math.min(index, 8) * 45, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [v, index]);
  return <Animated.View style={[style, { opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [10, 0] }) }] }]}>{children}</Animated.View>;
}

const useStyles = () => useThemedStyles(c => StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: spacing.md, paddingBottom: 10, backgroundColor: c.bg },
  back: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', backgroundColor: c.surfaceRaised, borderWidth: 1, borderColor: c.border },
  pressed: { opacity: 0.8, transform: [{ scale: 0.95 }] },
  headerText: { flex: 1, minWidth: 0 },
  title: { color: c.text, fontSize: 20, fontWeight: '800' },
  subtitle: { color: c.muted, fontSize: 13, marginTop: 1 },
  steps: { flexDirection: 'row', paddingHorizontal: spacing.md, paddingBottom: 12 },
  step: { flex: 1, alignItems: 'center', position: 'relative' },
  dot: { width: 24, height: 24, borderRadius: 12, borderWidth: 2, borderColor: c.border, backgroundColor: c.surface, alignItems: 'center', justifyContent: 'center', zIndex: 1 },
  dotText: { color: c.muted, fontSize: 11, fontWeight: '800' },
  stepLabel: { color: c.muted, fontSize: 11, marginTop: 4 },
  stepLabelOn: { color: c.text, fontWeight: '700' },
  line: { position: 'absolute', top: 11, left: '50%', right: '-50%', height: 2, backgroundColor: c.border, marginLeft: 14, marginRight: 14 },
  bottom: { paddingHorizontal: spacing.md, paddingTop: 12, backgroundColor: c.surfaceRaised, borderTopWidth: 1, borderTopColor: c.border, gap: 8 },
}));

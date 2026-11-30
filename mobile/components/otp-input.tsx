import { useEffect, useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useThemedStyles } from '@/hooks/use-themed-styles';

/**
 * Código de verificación dígito por dígito.
 * Un único TextInput invisible recibe el teclado, el pegado y el autocompletado de SMS
 * (oneTimeCode / sms-otp); las casillas solo lo representan. Así borrar, pegar y
 * autocompletar funcionan igual que en un campo normal.
 */
export function OtpInput({ value, onChange, onComplete, length = 6, autoFocus = true, error = false, disabled = false }: {
  value: string; onChange: (v: string) => void; onComplete?: (v: string) => void; length?: number; autoFocus?: boolean; error?: boolean; disabled?: boolean;
}) {
  const s = useStyles();
  const ref = useRef<TextInput>(null);
  const [focused, setFocused] = useState(false);
  const shake = useRef(new Animated.Value(0)).current;
  const blink = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(blink, { toValue: 0, duration: 450, useNativeDriver: true }),
      Animated.timing(blink, { toValue: 1, duration: 450, useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [blink]);

  useEffect(() => {
    if (!error) return;
    Animated.sequence([
      Animated.timing(shake, { toValue: 1, duration: 60, useNativeDriver: true }),
      Animated.timing(shake, { toValue: -1, duration: 60, useNativeDriver: true }),
      Animated.timing(shake, { toValue: 0.6, duration: 60, useNativeDriver: true }),
      Animated.timing(shake, { toValue: 0, duration: 60, useNativeDriver: true }),
    ]).start();
  }, [error, shake]);

  const handle = (raw: string) => {
    const next = raw.replace(/\D/g, '').slice(0, length);
    onChange(next);
    if (next.length === length) onComplete?.(next);
  };

  const active = Math.min(value.length, length - 1);
  return <Pressable onPress={() => ref.current?.focus()} accessibilityRole="none" disabled={disabled}>
    <Animated.View style={[s.row, { transform: [{ translateX: shake.interpolate({ inputRange: [-1, 1], outputRange: [-8, 8] }) }] }]}>
      {Array.from({ length }).map((_, i) => {
        const ch = value[i] || '';
        const isActive = focused && i === active && value.length < length;
        return <View key={i} style={[s.cell, ch ? s.cellFilled : null, isActive && s.cellActive, error && s.cellError]}>
          {ch ? <Text style={s.digit}>{ch}</Text> : isActive ? <Animated.View style={[s.caret, { opacity: blink }]} /> : null}
        </View>;
      })}
    </Animated.View>
    <TextInput
      ref={ref}
      value={value}
      onChangeText={handle}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      keyboardType="number-pad"
      textContentType="oneTimeCode"
      autoComplete="sms-otp"
      maxLength={length}
      autoFocus={autoFocus}
      editable={!disabled}
      caretHidden
      accessibilityLabel={`Código de ${length} dígitos`}
      style={s.hidden}
    />
  </Pressable>;
}

const useStyles = () => useThemedStyles(c => StyleSheet.create({
  row: { flexDirection: 'row', gap: 8, justifyContent: 'space-between' },
  cell: { flex: 1, maxWidth: 54, aspectRatio: 0.82, borderRadius: 14, borderWidth: 1.5, borderColor: c.border, backgroundColor: c.surface, alignItems: 'center', justifyContent: 'center' },
  cellFilled: { borderColor: c.borderSoft, backgroundColor: c.surfaceSoft },
  cellActive: { borderColor: c.primary, borderWidth: 2 },
  cellError: { borderColor: c.danger },
  digit: { color: c.text, fontSize: 24, fontWeight: '800', fontVariant: ['tabular-nums'] },
  caret: { width: 2, height: 24, borderRadius: 1, backgroundColor: c.primary },
  hidden: { position: 'absolute', opacity: 0.011, width: '100%', height: '100%', color: 'transparent' },
}));

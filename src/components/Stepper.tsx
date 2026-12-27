import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme, ThemeColors } from '../theme/ThemeContext';
import { getFormStyles } from './formStyles';

const MIN = 1;
const MAX = 99;

interface StepperProps {
  label: string;
  value: number;
  onChange: (value: number) => void;
  helper?: string;
  onPosition?: (y: number) => void;
}

/** A small whole number with minus and plus buttons */
export const Stepper: React.FC<StepperProps> = ({ label, value, onChange, helper, onPosition }) => {
  const { colors } = useTheme();
  const formStyles = getFormStyles(colors);
  const styles = getStyles(colors);

  const renderButton = (icon: 'remove' | 'add', newValue: number) => {
    const disabled = newValue < MIN || newValue > MAX;
    return (
      <TouchableOpacity
        style={[styles.button, disabled && styles.buttonDisabled]}
        onPress={() => onChange(newValue)}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${newValue}`}
      >
        <Ionicons name={icon} size={22} color={colors.primary} />
      </TouchableOpacity>
    );
  };

  return (
    <View style={formStyles.formGroup} onLayout={(e) => onPosition?.(e.nativeEvent.layout.y)}>
      <Text style={formStyles.label}>{label}</Text>
      <View style={styles.row}>
        {renderButton('remove', value - 1)}
        <Text style={styles.value}>{value}</Text>
        {renderButton('add', value + 1)}
      </View>
      {helper && <Text style={formStyles.helperText}>{helper}</Text>}
    </View>
  );
};

const getStyles = (colors: ThemeColors) => StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  button: {
    width: 48,
    height: 48,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonDisabled: {
    opacity: 0.4,
  },
  value: {
    minWidth: 56,
    textAlign: 'center',
    fontSize: 18,
    fontWeight: '600',
    color: colors.text,
  },
});

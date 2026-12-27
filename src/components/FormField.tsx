import React from 'react';
import { View, Text, TextInput, KeyboardTypeOptions } from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import { getFormStyles } from './formStyles';

interface FormFieldProps {
  label: string;
  value: string;
  onChangeText: (text: string) => void;
  placeholder?: string;
  keyboardType?: KeyboardTypeOptions;
  helper?: string;
  onFocus?: () => void;
  onPosition?: (y: number) => void;
}

/** A labelled text input for in the form modals */
export const FormField: React.FC<FormFieldProps> = ({
  label,
  value,
  onChangeText,
  placeholder,
  keyboardType,
  helper,
  onFocus,
  onPosition,
}) => {
  const { colors } = useTheme();
  const styles = getFormStyles(colors);

  return (
    <View style={styles.formGroup} onLayout={(e) => onPosition?.(e.nativeEvent.layout.y)}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        style={styles.input}
        value={value}
        onChangeText={onChangeText}
        onFocus={onFocus}
        placeholder={placeholder}
        placeholderTextColor={colors.textSecondary}
        keyboardType={keyboardType}
        accessibilityLabel={label}
      />
      {helper && <Text style={styles.helperText}>{helper}</Text>}
    </View>
  );
};

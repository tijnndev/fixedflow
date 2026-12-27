import React, { useEffect, useState } from 'react';
import { View, Text, TouchableOpacity, Modal, ScrollView, Platform, Keyboard } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../theme/ThemeContext';
import { useI18n } from '../i18n';
import { getFormStyles } from './formStyles';

interface FormSheetProps {
  title: string;
  onClose: () => void;
  onSave: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode; // Shown below the buttons
}

/** Bottom sheet with a title, form fields and cancel/save buttons. Visible while it's rendered. */
export const FormSheet: React.FC<FormSheetProps> = ({
  title,
  onClose,
  onSave,
  children,
  footer,
}) => {
  const { colors } = useTheme();
  const { t } = useI18n();
  const insets = useSafeAreaInsets();
  const styles = getFormStyles(colors);
  const [keyboardVisible, setKeyboardVisible] = useState(false);

  useEffect(() => {
    const showSub = Keyboard.addListener(
      Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow',
      () => setKeyboardVisible(true),
    );
    const hideSub = Keyboard.addListener(
      Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide',
      () => setKeyboardVisible(false),
    );
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  return (
    <Modal visible={true} animationType="slide" transparent={true} onRequestClose={onClose}>
      <View style={styles.modalOverlay}>
        <View style={[styles.modalContent, keyboardVisible && styles.modalContentKeyboardOpen]}>
          <ScrollView
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={[
              styles.scrollContent,
              { paddingBottom: keyboardVisible ? 120 : Math.max(insets.bottom, 20) },
            ]}
          >
            <Text style={styles.title}>{title}</Text>
            {children}
            <View style={styles.buttonRow}>
              <TouchableOpacity style={[styles.button, styles.cancelButton]} onPress={onClose}>
                <Text style={styles.cancelButtonText}>{t.form.cancel}</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.button, styles.saveButton]} onPress={onSave}>
                <Text style={styles.saveButtonText}>{t.form.save}</Text>
              </TouchableOpacity>
            </View>
            {footer}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
};

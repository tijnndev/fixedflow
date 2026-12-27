import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  Modal,
  ScrollView,
  Alert,
  Platform,
  Keyboard,
  Switch,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { RecurringPayment, Frequency, VariableSettings } from '../types/payment';
import { useTheme } from '../theme/ThemeContext';
import { useI18n } from '../i18n';
import { categoriesService } from '../services/categories';
import { toDateKey } from '../utils/dates';
import { parseDecimal } from '../utils/input';
import { FormField } from './FormField';
import { getFormStyles } from './formStyles';

// Supplements are usually ordered in advance, while fuel is bought on the day itself
const DEFAULT_LEAD_DAYS_KNOWN_USE = '7';
const DEFAULT_LEAD_DAYS_LEARNED_USE = '0';

interface PaymentFormModalProps {
  visible: boolean;
  payment?: RecurringPayment | null;
  onClose: () => void;
  onSave: (payment: Omit<RecurringPayment, 'id' | 'createdAt' | 'updatedAt'>) => void;
}

export const PaymentFormModal: React.FC<PaymentFormModalProps> = ({
  visible,
  payment,
  onClose,
  onSave,
}) => {
  const { colors } = useTheme();
  const { t } = useI18n();
  const insets = useSafeAreaInsets();
  const styles = getFormStyles(colors);
  const scrollViewRef = useRef<ScrollView>(null);
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  const inputPositions = useRef<Record<string, number>>({});

  // Record the Y position of each form group inside the ScrollView
  const handleFieldLayout = useCallback((fieldName: string, y: number) => {
    inputPositions.current[fieldName] = y;
  }, []);

  // Scroll the focused input into view when keyboard appears
  const scrollToField = useCallback((fieldName: string) => {
    setTimeout(() => {
      const y = inputPositions.current[fieldName];
      if (y !== undefined && scrollViewRef.current) {
        scrollViewRef.current.scrollTo({ y: Math.max(0, y - 80), animated: true });
      }
    }, 300);
  }, []);

  // Track keyboard visibility so we can adjust the modal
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

  const [categories, setCategories] = useState<string[]>([]);
  const [name, setName] = useState(payment?.name || '');
  const [amount, setAmount] = useState(payment?.amount.toString() || '');
  const [frequency, setFrequency] = useState<Frequency>(payment?.frequency || 'monthly');
  const [dueDay, setDueDay] = useState(payment?.dueDay.toString() || '1');
  const [category, setCategory] = useState(payment?.category || '');
  const [startDate, setStartDate] = useState(
    payment?.startDate || new Date().toISOString().split('T')[0]
  );

  // Settings of a variable payment
  const [unit, setUnit] = useState('');
  const [isUseKnown, setIsUseKnown] = useState(true);
  const [usePerDay, setUsePerDay] = useState('');
  const [packSize, setPackSize] = useState('');
  const [stockNow, setStockNow] = useState('');
  const [leadDays, setLeadDays] = useState(DEFAULT_LEAD_DAYS_KNOWN_USE);
  const [trackKm, setTrackKm] = useState(false);

  const isVariable = frequency === 'variable';
  // Once the stock is tracked, it's corrected from the list instead
  const asksForStock = isUseKnown && !payment?.variable?.usePerDay;

  useEffect(() => {
    const loadCategories = async () => {
      const allCategories = await categoriesService.getAllCategories();
      setCategories(allCategories);
    };
    if (visible) {
      loadCategories();
    }
  }, [visible]);

  React.useEffect(() => {
    if (payment) {
      setName(payment.name);
      setAmount(payment.amount.toString());
      setFrequency(payment.frequency);
      setDueDay(payment.dueDay.toString());
      setCategory(payment.category || '');
      setStartDate(payment.startDate);
    } else {
      // Reset form for new payment
      setName('');
      setAmount('');
      setFrequency('monthly');
      setDueDay('1');
      setCategory('');
      setStartDate(new Date().toISOString().split('T')[0]);
    }

    const variable = payment?.variable;
    const isKnown = variable ? variable.usePerDay !== undefined : true;
    setUnit(variable?.unit ?? '');
    setIsUseKnown(isKnown);
    setUsePerDay(variable?.usePerDay?.toString() ?? '');
    setPackSize(variable?.packSize?.toString() ?? '');
    setStockNow('');
    setLeadDays(variable?.leadDays.toString() ?? DEFAULT_LEAD_DAYS_KNOWN_USE);
    setTrackKm(variable?.trackKm ?? false);
  }, [payment, visible]);

  const handleUseKnownChange = (isKnown: boolean) => {
    if (isKnown === isUseKnown) return;
    setIsUseKnown(isKnown);
    setLeadDays(isKnown ? DEFAULT_LEAD_DAYS_KNOWN_USE : DEFAULT_LEAD_DAYS_LEARNED_USE);
  };

  /** The settings of a variable payment, or the message of what's invalid */
  const getVariableSettings = (): VariableSettings | string => {
    if (!unit.trim()) return t.validation.unitRequired;
    if (!/^\d+$/.test(leadDays.trim())) return t.validation.leadDaysInvalid;

    const settings = { unit: unit.trim(), leadDays: parseInt(leadDays, 10) };
    if (!isUseKnown) {
      return { ...settings, trackKm };
    }

    const usePerDayNum = parseDecimal(usePerDay);
    if (!(usePerDayNum > 0)) return t.validation.usePerDayInvalid;
    const packSizeNum = parseDecimal(packSize);
    if (!(packSizeNum > 0)) return t.validation.packSizeInvalid;

    const known = { ...settings, usePerDay: usePerDayNum, packSize: packSizeNum };
    if (!asksForStock || !stockNow.trim()) return known;

    const remaining = parseDecimal(stockNow);
    if (isNaN(remaining)) return t.validation.stockInvalid;
    const now = new Date();
    return {
      ...known,
      stockCount: { date: toDateKey(now), remaining, countedAt: now.toISOString() },
    };
  };

  const handleSave = () => {
    // Validation
    if (!name.trim()) {
      Alert.alert(t.validation.errorTitle, t.validation.nameRequired);
      return;
    }

    // Handle both comma and dot as decimal separator
    const normalizedAmount = amount.replace(',', '.');
    const amountNum = parseFloat(normalizedAmount);
    if (isNaN(amountNum) || amountNum <= 0) {
      Alert.alert(t.validation.errorTitle, t.validation.amountInvalid);
      return;
    }

    if (isVariable) {
      const variable = getVariableSettings();
      if (typeof variable === 'string') {
        Alert.alert(t.validation.errorTitle, variable);
        return;
      }
      onSave({
        name: name.trim(),
        amount: amountNum,
        frequency,
        dueDay: 1,
        category: category.trim() || undefined,
        startDate,
        variable,
      });
      return;
    }

    const dueDayNum = parseInt(dueDay, 10);
    if (isNaN(dueDayNum) || dueDayNum < 1 || dueDayNum > 31) {
      Alert.alert(t.validation.errorTitle, t.validation.dueDayInvalid);
      return;
    }

    onSave({
      name: name.trim(),
      amount: amountNum,
      frequency,
      dueDay: dueDayNum,
      category: category.trim() || undefined,
      startDate,
      variable: undefined,
    });
  };

  const renderChoice = (label: string, isActive: boolean, onPress: () => void) => (
    <TouchableOpacity
      key={label}
      style={[styles.categoryButton, isActive && styles.categoryButtonActive]}
      onPress={onPress}
    >
      <Text style={[styles.categoryButtonText, isActive && styles.categoryButtonTextActive]}>
        {label}
      </Text>
    </TouchableOpacity>
  );

  const renderVariableFields = () => (
    <>
      <View style={styles.formGroup} onLayout={(e) => handleFieldLayout('unit', e.nativeEvent.layout.y)}>
        <Text style={styles.label}>{t.variable.unit} {t.form.required}</Text>
        <TextInput
          style={styles.input}
          value={unit}
          onChangeText={setUnit}
          onFocus={() => scrollToField('unit')}
          placeholder={t.variable.unitPlaceholder}
          placeholderTextColor={colors.textSecondary}
          autoCapitalize="none"
          accessibilityLabel={t.variable.unit}
        />
        <View style={[styles.categoryButtons, styles.suggestions]}>
          {t.variable.unitSuggestions.map((suggestion) =>
            renderChoice(suggestion, unit === suggestion, () => setUnit(suggestion))
          )}
        </View>
      </View>

      <View style={styles.formGroup}>
        <Text style={styles.label}>{t.variable.dailyUse} {t.form.required}</Text>
        <View style={styles.categoryButtons}>
          {renderChoice(t.variable.useKnown, isUseKnown, () => handleUseKnownChange(true))}
          {renderChoice(t.variable.useLearned, !isUseKnown, () => handleUseKnownChange(false))}
        </View>
        {!isUseKnown && <Text style={styles.helperText}>{t.variable.useLearnedHelper}</Text>}
      </View>

      {isUseKnown && (
        <>
          <FormField
            label={`${t.variable.usePerDay} ${t.form.required}`}
            value={usePerDay}
            onChangeText={setUsePerDay}
            keyboardType="decimal-pad"
            onFocus={() => scrollToField('usePerDay')}
            onPosition={(y) => handleFieldLayout('usePerDay', y)}
          />
          <FormField
            label={`${t.variable.packSize} ${t.form.required}`}
            value={packSize}
            onChangeText={setPackSize}
            keyboardType="decimal-pad"
            onFocus={() => scrollToField('packSize')}
            onPosition={(y) => handleFieldLayout('packSize', y)}
          />
        </>
      )}

      {asksForStock && (
        <FormField
          label={t.variable.stockNow}
          value={stockNow}
          onChangeText={setStockNow}
          keyboardType="decimal-pad"
          helper={t.variable.stockNowHelper}
          onFocus={() => scrollToField('stockNow')}
          onPosition={(y) => handleFieldLayout('stockNow', y)}
        />
      )}

      {!isUseKnown && (
        <View style={[styles.formGroup, styles.switchRow]}>
          <Text style={styles.switchLabel}>{t.variable.trackKm}</Text>
          <Switch
            value={trackKm}
            onValueChange={setTrackKm}
            trackColor={{ false: colors.borderStrong, true: colors.primary }}
            accessibilityLabel={t.variable.trackKm}
          />
        </View>
      )}

      <FormField
        label={`${t.variable.leadDays} ${t.form.required}`}
        value={leadDays}
        onChangeText={setLeadDays}
        keyboardType="number-pad"
        onFocus={() => scrollToField('leadDays')}
        onPosition={(y) => handleFieldLayout('leadDays', y)}
      />
    </>
  );

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent={true}
      onRequestClose={onClose}
    >
      <View style={styles.modalOverlay}>
        <View style={[
          styles.modalContent,
          keyboardVisible && styles.modalContentKeyboardOpen,
        ]}>
          <ScrollView
            ref={scrollViewRef}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={[
              styles.scrollContent,
              keyboardVisible && { paddingBottom: 120 },
            ]}
          >
            <Text style={styles.title}>
              {payment ? t.form.titleEdit : t.form.titleAdd}
            </Text>

            <View style={styles.formGroup} onLayout={(e) => handleFieldLayout('name', e.nativeEvent.layout.y)}>
              <Text style={styles.label}>{t.form.name} {t.form.required}</Text>
              <TextInput
                style={styles.input}
                value={name}
                onChangeText={setName}
                onFocus={() => scrollToField('name')}
                placeholder={t.form.namePlaceholder}
                placeholderTextColor={colors.textSecondary}
              />
            </View>

            <View style={styles.formGroup} onLayout={(e) => handleFieldLayout('amount', e.nativeEvent.layout.y)}>
              <Text style={styles.label}>
                {isVariable ? t.variable.usualPrice : t.form.amount} {t.form.required}
              </Text>
              <TextInput
                style={styles.input}
                value={amount}
                onChangeText={setAmount}
                onFocus={() => scrollToField('amount')}
                placeholder={t.form.amountPlaceholder}
                keyboardType="decimal-pad"
                placeholderTextColor={colors.textSecondary}
              />
              {isVariable && <Text style={styles.helperText}>{t.variable.usualPriceHelper}</Text>}
            </View>

            <View style={styles.formGroup}>
              <Text style={styles.label}>{t.form.frequency} {t.form.required}</Text>
              <View style={styles.frequencyButtons}>
                {(['monthly', 'quarterly', 'yearly', 'installments', 'variable'] as Frequency[]).map((freq) => (
                  <TouchableOpacity
                    key={freq}
                    style={[
                      styles.frequencyButton,
                      frequency === freq && styles.frequencyButtonActive,
                    ]}
                    onPress={() => setFrequency(freq)}
                  >
                    <Text
                      style={[
                        styles.frequencyButtonText,
                        frequency === freq && styles.frequencyButtonTextActive,
                      ]}
                    >
                      {freq === 'monthly' 
                        ? t.form.monthly 
                        : freq === 'quarterly' 
                        ? t.form.quarterly 
                        : freq === 'yearly'
                        ? t.form.yearly
                        : freq === 'installments'
                        ? t.form.installments
                        : t.form.variable}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>

            {isVariable ? renderVariableFields() : (
              <>
                <View style={styles.formGroup} onLayout={(e) => handleFieldLayout('dueDay', e.nativeEvent.layout.y)}>
                  <Text style={styles.label}>{t.form.dueDay} {t.form.required}</Text>
                  <TextInput
                    style={styles.input}
                    value={dueDay}
                    onChangeText={setDueDay}
                    onFocus={() => scrollToField('dueDay')}
                    placeholder={t.form.dueDayPlaceholder}
                    keyboardType="number-pad"
                    placeholderTextColor={colors.textSecondary}
                  />
                </View>

                <View style={styles.formGroup} onLayout={(e) => handleFieldLayout('startDate', e.nativeEvent.layout.y)}>
                  <Text style={styles.label}>{t.form.startDate} {t.form.required}</Text>
                  <TextInput
                    style={styles.input}
                    value={startDate}
                    onChangeText={setStartDate}
                    onFocus={() => scrollToField('startDate')}
                    placeholder={t.form.startDatePlaceholder}
                    placeholderTextColor={colors.textSecondary}
                  />
                  <Text style={styles.helperText}>
                    {t.form.startDateHelper}
                  </Text>
                </View>
              </>
            )}

            <View style={styles.formGroup} onLayout={(e) => handleFieldLayout('category', e.nativeEvent.layout.y)}>
              <Text style={styles.label}>{t.form.category}</Text>
              <View style={styles.categoryButtons}>
                {categories.map((cat) => (
                  <TouchableOpacity
                    key={cat}
                    style={[
                      styles.categoryButton,
                      category === cat && styles.categoryButtonActive,
                    ]}
                    onPress={() => setCategory(category === cat ? '' : cat)}
                  >
                    <Text
                      style={[
                        styles.categoryButtonText,
                        category === cat && styles.categoryButtonTextActive,
                      ]}
                    >
                      {cat}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>

            <View style={[styles.buttonRow, { paddingBottom: Math.max(insets.bottom, 16) }]}>
              <TouchableOpacity
                style={[styles.button, styles.cancelButton]}
                onPress={onClose}
              >
                <Text style={styles.cancelButtonText}>{t.form.cancel}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.button, styles.saveButton]}
                onPress={handleSave}
              >
                <Text style={styles.saveButtonText}>{t.form.save}</Text>
              </TouchableOpacity>
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
};

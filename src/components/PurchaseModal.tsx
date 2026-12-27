import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Alert } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Purchase, RecurringPayment } from '../types/payment';
import { purchaseService } from '../services/purchases';
import { useTheme, ThemeColors } from '../theme/ThemeContext';
import { useI18n } from '../i18n';
import { useCurrency } from '../hooks/useCurrency';
import { parseDecimal } from '../utils/input';
import { sortPurchases } from '../utils/prediction';
import { emptyPurchaseInput, parsePurchaseInput, toPurchaseInput } from '../utils/purchaseInput';
import { describePurchase, formatShortDate } from '../utils/variableText';
import { FormField } from './FormField';
import { FormSheet } from './FormSheet';
import { PurchaseFields } from './PurchaseFields';

interface PurchaseModalProps {
  payment: RecurringPayment;
  purchases: Purchase[];
  initialPurchase?: Purchase; // Opens with this purchase to correct it
  onClose: () => void;
  onChanged: () => void; // A purchase was added, changed or deleted
}

/**
 * Log a purchase of a variable payment, and correct or delete earlier ones
 */
export const PurchaseModal: React.FC<PurchaseModalProps> = ({
  payment,
  purchases,
  initialPurchase,
  onClose,
  onChanged,
}) => {
  const { colors } = useTheme();
  const { t, language } = useI18n();
  const { formatCurrency } = useCurrency();
  const styles = getStyles(colors);

  const settings = payment.variable;
  const isUseKnown = settings?.usePerDay !== undefined;
  const paymentPurchases = sortPurchases(
    purchases.filter(purchase => purchase.paymentId === payment.id)
  ).reverse();
  // A bottle usually has the same size as the last one, while a fill-up differs
  const newInput = emptyPurchaseInput(
    isUseKnown && paymentPurchases[0] ? toPurchaseInput(paymentPurchases[0], true).quantity : ''
  );

  const [editing, setEditing] = useState<Purchase | null>(initialPurchase ?? null);
  const [amount, setAmount] = useState(initialPurchase?.amount.toString() ?? '');
  const [input, setInput] = useState(
    initialPurchase ? toPurchaseInput(initialPurchase, isUseKnown) : newInput
  );

  const fillForm = (purchase: Purchase | null) => {
    setEditing(purchase);
    setAmount(purchase?.amount.toString() ?? '');
    setInput(purchase ? toPurchaseInput(purchase, isUseKnown) : newInput);
  };

  const stopEditing = () => {
    if (initialPurchase) {
      onClose();
    } else {
      fillForm(null);
    }
  };

  const handleSave = async () => {
    const amountNum = parseDecimal(amount);
    if (!(amountNum > 0)) {
      Alert.alert(t.validation.errorTitle, t.validation.amountInvalid);
      return;
    }

    const others = paymentPurchases.filter(purchase => purchase.id !== editing?.id);
    const details = parsePurchaseInput(input, { needsQuantity: isUseKnown, others, t });
    if (typeof details === 'string') {
      Alert.alert(t.validation.errorTitle, details);
      return;
    }

    const values = { ...details, amount: amountNum };
    try {
      if (editing) {
        await purchaseService.updatePurchase(editing.id, values);
        stopEditing();
      } else {
        await purchaseService.addPurchase({ ...values, paymentId: payment.id });
        onClose();
      }
      onChanged();
    } catch (error) {
      Alert.alert(t.error.title, t.error.savePurchase);
    }
  };

  const handleDelete = (purchase: Purchase) => {
    Alert.alert(t.alert.deletePurchaseTitle, t.alert.deletePurchaseMessage, [
      { text: t.form.cancel, style: 'cancel' },
      {
        text: t.list.deleteButton,
        style: 'destructive',
        onPress: async () => {
          try {
            await purchaseService.deletePurchase(purchase.id);
            if (editing?.id === purchase.id) {
              fillForm(null);
            }
            onChanged();
          } catch (error) {
            Alert.alert(t.error.title, t.error.deletePurchase);
          }
        },
      },
    ]);
  };

  const renderHistoryItem = (purchase: Purchase) => (
    <View key={purchase.id} style={styles.historyItem}>
      <TouchableOpacity style={styles.historyText} onPress={() => fillForm(purchase)}>
        <Text style={[styles.historyDate, editing?.id === purchase.id && styles.historyDateActive]}>
          {formatShortDate(purchase.date, language, true)}
        </Text>
        <Text style={styles.historyDetails}>{describePurchase(purchase, { t, language, formatCurrency })}</Text>
      </TouchableOpacity>
      <TouchableOpacity
        style={styles.deleteButton}
        onPress={() => handleDelete(purchase)}
        accessibilityLabel={t.alert.deletePurchaseTitle}
      >
        <Ionicons name="trash-outline" size={20} color={colors.error} />
      </TouchableOpacity>
    </View>
  );

  return (
    <FormSheet
      title={`${editing ? t.variable.editPurchaseTitle : t.variable.addPurchaseTitle}: ${payment.name}`}
      onClose={editing ? stopEditing : onClose}
      onSave={handleSave}
      footer={paymentPurchases.length > 0 && (
        <View style={styles.history}>
          <Text style={styles.historyTitle}>{t.variable.history}</Text>
          {paymentPurchases.map(renderHistoryItem)}
        </View>
      )}
    >
      <FormField
        label={`${t.form.amount} ${t.form.required}`}
        value={amount}
        onChangeText={setAmount}
        placeholder={t.form.amountPlaceholder}
        keyboardType="decimal-pad"
        helper={isUseKnown ? t.variable.totalAmountHelper : undefined}
      />
      <PurchaseFields
        input={input}
        onChange={setInput}
        amount={amount}
        isUseKnown={isUseKnown}
        usePerDay={settings?.usePerDay}
        showOdometer={settings?.trackKm ?? false}
      />
    </FormSheet>
  );
};

const getStyles = (colors: ThemeColors) => StyleSheet.create({
  history: {
    marginTop: 28,
  },
  historyTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.text,
    marginBottom: 4,
  },
  historyItem: {
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  historyText: {
    flex: 1,
    paddingVertical: 10,
  },
  historyDate: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.text,
  },
  historyDateActive: {
    color: colors.primary,
  },
  historyDetails: {
    fontSize: 13,
    color: colors.textSecondary,
    marginTop: 2,
  },
  deleteButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

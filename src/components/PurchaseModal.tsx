import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Alert } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Purchase, RecurringPayment } from '../types/payment';
import { purchaseService } from '../services/purchases';
import { useTheme, ThemeColors } from '../theme/ThemeContext';
import { useI18n } from '../i18n';
import { useCurrency } from '../hooks/useCurrency';
import { isDateKey, toDateKey } from '../utils/dates';
import { parseDecimal } from '../utils/input';
import { sortPurchases } from '../utils/prediction';
import { formatQuantity, formatShortDate } from '../utils/variableText';
import { FormField } from './FormField';
import { FormSheet } from './FormSheet';

interface PurchaseModalProps {
  payment: RecurringPayment;
  purchases: Purchase[];
  onClose: () => void;
  onChanged: () => void; // A purchase was added, changed or deleted
}

/** Whether the odometer reading fits between those of earlier and later purchases */
function isOdometerInOrder(date: string, odometer: number, others: Purchase[]): boolean {
  return others.every(other =>
    !other.odometer
    || other.date === date
    || (other.date < date ? other.odometer < odometer : other.odometer > odometer)
  );
}

/**
 * Log a purchase of a variable payment, and correct or delete earlier ones
 */
export const PurchaseModal: React.FC<PurchaseModalProps> = ({
  payment,
  purchases,
  onClose,
  onChanged,
}) => {
  const { colors } = useTheme();
  const { t, language } = useI18n();
  const { formatCurrency } = useCurrency();
  const styles = getStyles(colors);

  const settings = payment.variable;
  const paymentPurchases = purchases.filter(purchase => purchase.paymentId === payment.id);
  const defaultQuantity = settings?.packSize?.toString() ?? '';

  const [editing, setEditing] = useState<Purchase | null>(null);
  const [date, setDate] = useState(toDateKey(new Date()));
  const [amount, setAmount] = useState('');
  const [quantity, setQuantity] = useState(defaultQuantity);
  const [odometer, setOdometer] = useState('');

  const fillForm = (purchase: Purchase | null) => {
    setEditing(purchase);
    setDate(purchase?.date ?? toDateKey(new Date()));
    setAmount(purchase?.amount.toString() ?? '');
    setQuantity(purchase ? purchase.quantity?.toString() ?? '' : defaultQuantity);
    setOdometer(purchase?.odometer?.toString() ?? '');
  };

  const handleSave = async () => {
    if (!settings) return;

    if (!isDateKey(date.trim()) || date.trim() > toDateKey(new Date())) {
      Alert.alert(t.validation.errorTitle, t.validation.dateInvalid);
      return;
    }

    const amountNum = parseDecimal(amount);
    if (!(amountNum > 0)) {
      Alert.alert(t.validation.errorTitle, t.validation.amountInvalid);
      return;
    }

    // The stock can't be tracked without a quantity
    const needsQuantity = settings.usePerDay !== undefined;
    const quantityNum = quantity.trim() || needsQuantity ? parseDecimal(quantity) : undefined;
    if (quantityNum !== undefined && !(quantityNum > 0)) {
      Alert.alert(t.validation.errorTitle, t.validation.quantityInvalid);
      return;
    }

    const odometerNum = odometer.trim() ? parseDecimal(odometer) : undefined;
    const others = paymentPurchases.filter(purchase => purchase.id !== editing?.id);
    if (odometerNum !== undefined && !(odometerNum > 0 && isOdometerInOrder(date.trim(), odometerNum, others))) {
      Alert.alert(t.validation.errorTitle, t.validation.odometerInvalid);
      return;
    }

    const values = {
      date: date.trim(),
      amount: amountNum,
      quantity: quantityNum,
      odometer: odometerNum,
    };
    try {
      if (editing) {
        await purchaseService.updatePurchase(editing.id, values);
        fillForm(null);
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

  const renderHistoryItem = (purchase: Purchase) => {
    const details = [
      formatCurrency(purchase.amount),
      purchase.quantity && `${formatQuantity(purchase.quantity, language)} ${settings?.unit}`,
      purchase.odometer && `${formatQuantity(purchase.odometer, language)} km`,
    ].filter(Boolean).join(' • ');

    return (
      <View key={purchase.id} style={styles.historyItem}>
        <TouchableOpacity style={styles.historyText} onPress={() => fillForm(purchase)}>
          <Text style={[styles.historyDate, editing?.id === purchase.id && styles.historyDateActive]}>
            {formatShortDate(purchase.date, language, true)}
          </Text>
          <Text style={styles.historyDetails}>{details}</Text>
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
  };

  return (
    <FormSheet
      title={`${editing ? t.variable.editPurchaseTitle : t.variable.addPurchaseTitle}: ${payment.name}`}
      onClose={editing ? () => fillForm(null) : onClose}
      onSave={handleSave}
      footer={paymentPurchases.length > 0 && (
        <View style={styles.history}>
          <Text style={styles.historyTitle}>{t.variable.history}</Text>
          {sortPurchases(paymentPurchases).reverse().map(renderHistoryItem)}
        </View>
      )}
    >
      <FormField
        label={`${t.form.amount} ${t.form.required}`}
        value={amount}
        onChangeText={setAmount}
        placeholder={t.form.amountPlaceholder}
        keyboardType="decimal-pad"
      />
      <FormField
        label={`${t.variable.quantity} (${settings?.unit})${settings?.usePerDay ? ` ${t.form.required}` : ''}`}
        value={quantity}
        onChangeText={setQuantity}
        keyboardType="decimal-pad"
      />
      {settings?.trackKm && (
        <FormField
          label={t.variable.odometer}
          value={odometer}
          onChangeText={setOdometer}
          keyboardType="decimal-pad"
        />
      )}
      <FormField
        label={`${t.variable.date} ${t.form.required}`}
        value={date}
        onChangeText={setDate}
        placeholder={t.form.startDatePlaceholder}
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

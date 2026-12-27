import React, { useState } from 'react';
import { Alert } from 'react-native';
import { Purchase, RecurringPayment } from '../types/payment';
import { storageService } from '../services/storage';
import { useI18n } from '../i18n';
import { toDateKey } from '../utils/dates';
import { parseDecimal } from '../utils/input';
import { getRemainingStock } from '../utils/prediction';
import { FormField } from './FormField';
import { FormSheet } from './FormSheet';

interface StockModalProps {
  payment: RecurringPayment;
  purchases: Purchase[];
  onClose: () => void;
  onChanged: () => void;
}

/**
 * Correct how much is left, e.g. after days on which nothing was used
 */
export const StockModal: React.FC<StockModalProps> = ({ payment, purchases, onClose, onChanged }) => {
  const { t } = useI18n();
  const [remaining, setRemaining] = useState(() => {
    const stock = getRemainingStock(payment, purchases);
    return stock === undefined ? '' : String(Math.round(stock));
  });

  const handleSave = async () => {
    if (!payment.variable) return;

    const remainingNum = parseDecimal(remaining);
    if (isNaN(remainingNum)) {
      Alert.alert(t.validation.errorTitle, t.validation.stockInvalid);
      return;
    }

    const now = new Date();
    try {
      await storageService.updatePayment(payment.id, {
        variable: {
          ...payment.variable,
          stockCount: { date: toDateKey(now), remaining: remainingNum, countedAt: now.toISOString() },
        },
      });
      onClose();
      onChanged();
    } catch (error) {
      Alert.alert(t.error.title, t.error.savePayment);
    }
  };

  return (
    <FormSheet
      title={`${t.variable.stockTitle}: ${payment.name}`}
      onClose={onClose}
      onSave={handleSave}
    >
      <FormField
        label={`${t.variable.stockRemaining} (${payment.variable?.unit ?? ''})`}
        value={remaining}
        onChangeText={setRemaining}
        keyboardType="decimal-pad"
      />
    </FormSheet>
  );
};

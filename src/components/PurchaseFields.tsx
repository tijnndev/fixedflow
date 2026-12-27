import React from 'react';
import { useI18n } from '../i18n';
import { useCurrency } from '../hooks/useCurrency';
import { PurchaseInput } from '../utils/purchaseInput';
import { describePacks } from '../utils/variableText';
import { FormField } from './FormField';
import { Stepper } from './Stepper';

interface PurchaseFieldsProps {
  input: PurchaseInput;
  onChange: (input: PurchaseInput) => void;
  amount: string; // Only to show the price per pack
  isUseKnown: boolean; // Bought in packs, and the quantity is required
  usePerDay?: number;
  showOdometer: boolean;
  onFieldFocus?: (fieldName: string) => void;
  onFieldPosition?: (fieldName: string, y: number) => void;
}

/** The quantity, start date and odometer of a purchase */
export const PurchaseFields: React.FC<PurchaseFieldsProps> = ({
  input,
  onChange,
  amount,
  isUseKnown,
  usePerDay,
  showOdometer,
  onFieldFocus,
  onFieldPosition,
}) => {
  const { t, language } = useI18n();
  const { formatCurrency } = useCurrency();

  const getFieldProps = (fieldName: 'quantity' | 'date' | 'odometer') => ({
    value: input[fieldName],
    onChangeText: (text: string) => onChange({ ...input, [fieldName]: text }),
    onFocus: () => onFieldFocus?.(fieldName),
    onPosition: (y: number) => onFieldPosition?.(fieldName, y),
  });

  return (
    <>
      <FormField
        {...getFieldProps('quantity')}
        label={isUseKnown ? `${t.variable.quantityPerPack} ${t.form.required}` : t.variable.quantity}
        helper={isUseKnown ? t.variable.quantityPerPackHelper : t.variable.quantityHelper}
        keyboardType="decimal-pad"
      />
      {isUseKnown && (
        <Stepper
          label={t.variable.packs}
          value={input.packs}
          onChange={(packs) => onChange({ ...input, packs })}
          helper={describePacks(input, amount, usePerDay, { t, language, formatCurrency })}
        />
      )}
      <FormField
        {...getFieldProps('date')}
        label={`${t.form.startDate} ${t.form.required}`}
        helper={t.variable.startDateHelper}
        placeholder={t.form.startDatePlaceholder}
      />
      {showOdometer && (
        <FormField
          {...getFieldProps('odometer')}
          label={t.variable.odometer}
          keyboardType="decimal-pad"
        />
      )}
    </>
  );
};

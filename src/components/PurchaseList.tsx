import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { Purchase } from '../types/payment';
import { useTheme, ThemeColors } from '../theme/ThemeContext';
import { useI18n } from '../i18n';
import { useCurrency } from '../hooks/useCurrency';
import { sortPurchases } from '../utils/prediction';
import { describePurchase, fillTemplate, formatShortDate } from '../utils/variableText';

const MAX_VISIBLE = 3;

interface PurchaseListProps {
  purchases: Purchase[];
  onPressPurchase: (purchase: Purchase) => void;
  onShowAll: () => void;
}

/** The latest purchases of a product */
export const PurchaseList: React.FC<PurchaseListProps> = ({ purchases, onPressPurchase, onShowAll }) => {
  const { colors } = useTheme();
  const { t, language } = useI18n();
  const { formatCurrency } = useCurrency();
  const styles = getStyles(colors);

  if (purchases.length === 0) return null;

  return (
    <View style={styles.container}>
      <Text style={styles.title}>{t.variable.purchases}</Text>
      {sortPurchases(purchases).reverse().slice(0, MAX_VISIBLE).map((purchase) => (
        <TouchableOpacity key={purchase.id} style={styles.row} onPress={() => onPressPurchase(purchase)}>
          <Text style={styles.date}>{formatShortDate(purchase.date, language)}</Text>
          <Text style={styles.description}>
            {describePurchase(purchase, { t, language, formatCurrency })}
          </Text>
        </TouchableOpacity>
      ))}
      {purchases.length > MAX_VISIBLE && (
        <TouchableOpacity style={styles.row} onPress={onShowAll}>
          <Text style={styles.showAll}>
            {fillTemplate(t.variable.showAllPurchases, { count: String(purchases.length) })}
          </Text>
        </TouchableOpacity>
      )}
    </View>
  );
};

const getStyles = (colors: ThemeColors) => StyleSheet.create({
  container: {
    marginTop: 4,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  title: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.text,
    marginBottom: 2,
  },
  row: {
    flexDirection: 'row',
    gap: 10,
    paddingVertical: 8,
  },
  date: {
    minWidth: 52,
    fontSize: 13,
    fontWeight: '600',
    color: colors.primary,
  },
  description: {
    flex: 1,
    fontSize: 13,
    color: colors.textSecondary,
  },
  showAll: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.primary,
  },
});

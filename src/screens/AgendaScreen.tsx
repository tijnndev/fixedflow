import React, { useState, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Alert,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { RecurringPayment, PaymentOccurrence, PaymentStatus, Purchase } from '../types/payment';
import { storageService } from '../services/storage';
import { purchaseService } from '../services/purchases';
import {
  getPaymentsByDay,
  getPaymentOccurrencesInRange,
  calculateMonthlyTotal,
  calculateDailyTotal,
  getDaysInMonth,
  getMonthName,
} from '../utils/recurrence';
import { toDateKey } from '../utils/dates';
import { describeVariableOccurrence } from '../utils/variableText';
import { PaymentCard } from '../components/PaymentCard';
import { PurchaseModal } from '../components/PurchaseModal';
import { EmptyState } from '../components/EmptyState';
import { useTheme } from '../theme/ThemeContext';
import { Ionicons } from '@expo/vector-icons';
import { useI18n } from '../i18n';
import { useCurrency } from '../hooks/useCurrency';
import { notificationService } from '../services/notification';
import { paymentStatusService } from '../services/paymentStatus';
import { monthPeriodService } from '../services/monthPeriod';

import { ThemeColors } from '../theme/ThemeContext';

export const AgendaScreen: React.FC = () => {
  const { colors, isDark } = useTheme();
  const { t, language } = useI18n();
  const insets = useSafeAreaInsets();
  const { formatCurrency, reloadCurrency } = useCurrency();
  const styles = getStyles(colors, isDark);
  const [payments, setPayments] = useState<RecurringPayment[]>([]);
  const [purchases, setPurchases] = useState<Purchase[]>([]);
  const [purchasePayment, setPurchasePayment] = useState<RecurringPayment | null>(null);
  const [currentDate, setCurrentDate] = useState(new Date());
  const [selectedDay, setSelectedDay] = useState<number | null>(null);
  const [currencyVersion, setCurrencyVersion] = useState(0);
  const [paymentStatuses, setPaymentStatuses] = useState<Map<string, PaymentStatus>>(new Map());
  const [monthStartDay, setMonthStartDay] = useState(1);

  const year = currentDate.getFullYear();
  const month = currentDate.getMonth();

  const loadPayments = async () => {
    try {
      const data = await storageService.getPayments();
      const loggedPurchases = await purchaseService.getPurchases();
      setPayments(data);
      setPurchases(loggedPurchases);
      
      // Load the month period start day
      const startDay = await monthPeriodService.getStartDay();
      setMonthStartDay(startDay);
      
      // Load payment statuses
      await loadPaymentStatuses();
      
      // Schedule notifications for all payments
      await notificationService.scheduleAllPaymentNotifications(data, loggedPurchases, t);
    } catch (error) {
      Alert.alert(t.error.title, t.error.loadPayments);
    }
  };

  const loadPaymentStatuses = async () => {
    try {
      // Load every status, not just this month's: the month period can run into the next month
      const statuses = new Map<string, PaymentStatus>();
      const allStatuses = await paymentStatusService.getAllStatuses();
      allStatuses.forEach(status => {
        statuses.set(`${status.paymentId}-${status.date}`, status.status);
      });
      
      setPaymentStatuses(statuses);
    } catch (error) {
      console.error('Error loading payment statuses:', error);
    }
  };

  const handleMarkStatus = async (
    occurrence: PaymentOccurrence,
    status: PaymentStatus
  ) => {
    try {
      await paymentStatusService.setStatus(
        occurrence.payment.id,
        occurrence.date,
        status
      );
      
      // Reload statuses
      await loadPaymentStatuses();
      
      // Show feedback
      const message = status === 'paid' 
        ? t.status.markedPaid
        : status === 'skipped'
        ? t.status.markedSkipped
        : t.status.markedPending;
      
      // Update notifications
      await notificationService.scheduleAllPaymentNotifications(payments, purchases, t);
    } catch (error) {
      Alert.alert(t.error.title, 'Failed to update payment status');
    }
  };

  useFocusEffect(
    useCallback(() => {
      loadPayments();
      reloadCurrency();
      setCurrencyVersion(prev => prev + 1);
    }, [t])
  );

  const getStatus = (occurrence: PaymentOccurrence): PaymentStatus => {
    // Variable payments are paid by logging a purchase. A status can't be
    // stored for a predicted date, because that date moves.
    if (occurrence.purchase) return 'paid';
    if (occurrence.isPredicted) return 'pending';
    return paymentStatuses.get(`${occurrence.payment.id}-${toDateKey(occurrence.date)}`) || 'pending';
  };

  const paymentsByDay = getPaymentsByDay(payments, year, month, purchases);
  const monthlyTotal = calculateMonthlyTotal(payments, year, month, purchases);

  // Month period range (e.g. 25th - 24th when start day is 25)
  const periodRange = monthPeriodService.getPeriodRange(year, month, monthStartDay);

  // Calculate subtotal of payments still pending (not paid/skipped) within the month period
  const pendingSubtotal = (() => {
    const occurrences = getPaymentOccurrencesInRange(payments, periodRange.start, periodRange.end, purchases);
    return occurrences.reduce(
      (sum, occurrence) => (getStatus(occurrence) === 'pending' ? sum + occurrence.amount : sum),
      0
    );
  })();

  const goToPreviousMonth = () => {
    setCurrentDate(new Date(year, month - 1, 1));
    setSelectedDay(null);
  };

  const goToNextMonth = () => {
    setCurrentDate(new Date(year, month + 1, 1));
    setSelectedDay(null);
  };

  const renderCalendar = () => {
    const daysInMonth = getDaysInMonth(year, month);
    const firstDayOfMonth = new Date(year, month, 1).getDay();
    
    // Get today's date for highlighting
    const today = new Date();
    const isCurrentMonth = today.getFullYear() === year && today.getMonth() === month;
    const currentDayOfMonth = today.getDate();
    
    const weeks: (number | null)[][] = [];
    let currentWeek: (number | null)[] = [];
    
    // Fill in empty days before the first day
    for (let i = 0; i < firstDayOfMonth; i++) {
      currentWeek.push(null);
    }
    
    // Fill in the actual days
    for (let day = 1; day <= daysInMonth; day++) {
      currentWeek.push(day);
      if (currentWeek.length === 7) {
        weeks.push(currentWeek);
        currentWeek = [];
      }
    }
    
    // Fill in remaining empty days
    if (currentWeek.length > 0) {
      while (currentWeek.length < 7) {
        currentWeek.push(null);
      }
      weeks.push(currentWeek);
    }

    return (
      <View style={styles.calendar}>
        {/* Day labels */}
        <View style={styles.weekRow}>
          {[t.days.sun, t.days.mon, t.days.tue, t.days.wed, t.days.thu, t.days.fri, t.days.sat].map((day) => (
            <View key={day} style={styles.dayLabel}>
              <Text style={styles.dayLabelText}>{day}</Text>
            </View>
          ))}
        </View>

        {/* Calendar days */}
        {weeks.map((week, weekIndex) => (
          <View key={weekIndex} style={styles.weekRow}>
            {week.map((day, dayIndex) => {
              if (day === null) {
                return <View key={dayIndex} style={styles.dayCell} />;
              }

              const hasPayments = paymentsByDay.has(day);
              const isSelected = selectedDay === day;
              const isToday = isCurrentMonth && day === currentDayOfMonth;
              const dayTotal = hasPayments
                ? calculateDailyTotal(paymentsByDay.get(day)!)
                : 0;
              const isEstimate = paymentsByDay.get(day)?.some(occurrence => occurrence.isPredicted);

              // Calculate status color for this day
              let statusColor = null;
              if (hasPayments) {
                const dayPaymentsList = paymentsByDay.get(day)!;
                
                // Check statuses of all payments on this day
                let allPaid = true;
                let anyPaid = false;
                let anySkipped = false;
                
                dayPaymentsList.forEach(occurrence => {
                  const status = getStatus(occurrence);
                  
                  if (status === 'paid') {
                    anyPaid = true;
                  } else if (status === 'skipped') {
                    anySkipped = true;
                    allPaid = false;
                  } else {
                    allPaid = false;
                  }
                });
                
                // Determine color based on statuses
                if (allPaid && anyPaid) {
                  statusColor = '#10b981'; // Green - all paid
                } else if (anyPaid) {
                  statusColor = '#3b82f6'; // Blue - partially paid
                } else if (anySkipped) {
                  statusColor = '#f59e0b'; // Orange - has skipped
                }
              }

              return (
                <TouchableOpacity
                  key={dayIndex}
                  style={[
                    styles.dayCell,
                    hasPayments && styles.dayCellWithPayments,
                    statusColor && !isSelected && { backgroundColor: statusColor + '20' },
                    isToday && styles.dayCellToday,
                    isSelected && styles.dayCellSelected,
                  ]}
                  onPress={() => setSelectedDay(day)}
                >
                  {statusColor && !isSelected && (
                    <View style={[styles.statusIndicator, { backgroundColor: statusColor }]} />
                  )}
                  <Text
                    style={[
                      styles.dayNumber,
                      hasPayments && styles.dayNumberWithPayments,
                      isToday && styles.dayNumberToday,
                      isSelected && styles.dayNumberSelected,
                    ]}
                  >
                    {day}
                  </Text>
                  {dayTotal > 0 && (
                    <Text style={[
                      styles.dayAmount,
                      isSelected && styles.dayAmountSelected,
                    ]}>
                      {isEstimate && '~'}{formatCurrency(dayTotal)}
                    </Text>
                  )}
                </TouchableOpacity>
              );
            })}
          </View>
        ))}
      </View>
    );
  };

  const renderSelectedDayPayments = () => {
    if (selectedDay === null) {
      return (
        <View style={styles.emptySelection}>
          <Text style={styles.emptySelectionText}>
            {t.agenda.selectDay}
          </Text>
        </View>
      );
    }

    const dayPayments = paymentsByDay.get(selectedDay);
    if (!dayPayments || dayPayments.length === 0) {
      return (
        <View style={styles.emptySelection}>
          <Text style={styles.emptySelectionText}>
            {t.agenda.noPaymentsOn} {getMonthName(month)} {selectedDay}
          </Text>
        </View>
      );
    }

    const dayTotal = calculateDailyTotal(dayPayments);

    return (
      <View style={styles.selectedDayContainer}>
        <View style={styles.selectedDayHeader}>
          <Text style={styles.selectedDayTitle}>
            {getMonthName(month)} {selectedDay}, {year}
          </Text>
          <Text style={styles.selectedDayTotal}>
            {t.agenda.total} {dayPayments.some(occurrence => occurrence.isPredicted) && '~'}{formatCurrency(dayTotal)}
          </Text>
        </View>
        <ScrollView style={styles.selectedDayPayments}>
          {dayPayments.map((occurrence, index) => {
            const isVariable = occurrence.payment.frequency === 'variable';
            
            return (
              <PaymentCard
                key={`${occurrence.payment.id}-${index}-${currencyVersion}`}
                payment={occurrence.payment}
                amount={occurrence.amount}
                isEstimate={occurrence.isPredicted}
                details={isVariable
                  ? [describeVariableOccurrence(occurrence, { t, language, formatCurrency })]
                  : undefined}
                onAddPurchase={occurrence.isPredicted
                  ? () => setPurchasePayment(occurrence.payment)
                  : undefined}
                showActions={false}
                showStatusActions={!isVariable}
                status={getStatus(occurrence)}
                onMarkAsPaid={() => handleMarkStatus(occurrence, 'paid')}
                onMarkAsSkipped={() => handleMarkStatus(occurrence, 'skipped')}
                onMarkAsPending={() => handleMarkStatus(occurrence, 'pending')}
              />
            );
          })}
        </ScrollView>
      </View>
    );
  };

  if (payments.length === 0) {
    return (
      <View style={[styles.container, { paddingTop: insets.top }]}>
        <View style={styles.header}>
          <Text style={styles.title}>{t.agenda.title}</Text>
        </View>
        <EmptyState
          title={t.agenda.emptyTitle}
          message={t.agenda.emptyMessage}
        />
      </View>
    );
  }

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <Text style={styles.title}>{t.agenda.title}</Text>
        
        <View style={styles.monthSelector}>
          <TouchableOpacity onPress={goToPreviousMonth} style={styles.monthButton}>
            <Ionicons name="chevron-back" size={24} color={colors.primary} />
          </TouchableOpacity>
          <Text style={styles.monthTitle}>
            {getMonthName(month)} {year}
          </Text>
          <TouchableOpacity onPress={goToNextMonth} style={styles.monthButton}>
            <Ionicons name="chevron-forward" size={24} color={colors.primary} />
          </TouchableOpacity>
        </View>

        <View style={styles.totalContainer}>
          <View style={styles.totalSubtotalRow}>
            <Text style={styles.subtotalLabel}>{t.agenda.stillToPay}</Text>
            <Text style={styles.subtotalAmount}>{formatCurrency(pendingSubtotal)}</Text>
          </View>
          {monthStartDay !== 1 && (
            <Text style={styles.periodLabel}>
              {t.agenda.periodRange.replace('{start}', String(periodRange.start.getDate())).replace('{end}', String(periodRange.end.getDate()))}
            </Text>
          )}
          <View style={styles.totalDivider} />
          <View style={styles.totalMonthRow}>
            <Text style={styles.totalLabel}>{t.agenda.totalMonth}</Text>
            <Text style={styles.totalAmount}>{formatCurrency(monthlyTotal)}</Text>
          </View>
        </View>
      </View>

      <ScrollView style={styles.content}>
        {renderCalendar()}
        {renderSelectedDayPayments()}
      </ScrollView>

      {purchasePayment && (
        <PurchaseModal
          payment={purchasePayment}
          purchases={purchases}
          onClose={() => setPurchasePayment(null)}
          onChanged={loadPayments}
        />
      )}
    </View>
  );
};

const getStyles = (colors: ThemeColors, isDark: boolean) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  header: {
    backgroundColor: colors.card,
    padding: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: isDark ? 0.3 : 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  title: {
    fontSize: 28,
    fontWeight: '700',
    color: colors.text,
    marginBottom: 16,
    userSelect: "none"
  },
  monthSelector: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  monthButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  monthTitle: {
    fontSize: 20,
    fontWeight: '600',
    color: colors.text,
    userSelect: "none"
  },
  totalContainer: {
    backgroundColor: colors.highlight,
    padding: 16,
    borderRadius: 10,
  },
  totalSubtotalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  subtotalLabel: {
    fontSize: 18,
    fontWeight: '700',
    color: colors.text,
  },
  subtotalAmount: {
    fontSize: 28,
    fontWeight: '800',
    color: colors.primary,
  },
  periodLabel: {
    fontSize: 12,
    fontWeight: '500',
    color: colors.textSecondary,
    marginBottom: 8,
  },
  totalDivider: {
    height: 1,
    backgroundColor: colors.border,
    marginBottom: 8,
    opacity: 0.5,
  },
  totalMonthRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  totalLabel: {
    fontSize: 13,
    fontWeight: '500',
    color: colors.textSecondary,
  },
  totalAmount: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  content: {
    flex: 1,
  },
  calendar: {
    backgroundColor: colors.card,
    margin: 16,
    padding: 12,
    borderRadius: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  weekRow: {
    flexDirection: 'row',
    marginBottom: 8,
  },
  dayLabel: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 8,
  },
  dayLabelText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  dayCell: {
    flex: 1,
    aspectRatio: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 8,
    margin: 2,
    position: 'relative',
  },
  statusIndicator: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  dayCellWithPayments: {
    backgroundColor: colors.highlight,
  },
  dayCellToday: {
    borderWidth: 2,
    borderColor: colors.primary,
    backgroundColor: isDark ? 'rgba(79, 70, 229, 0.2)' : 'rgba(79, 70, 229, 0.1)',
  },
  dayCellSelected: {
    backgroundColor: colors.primary,
  },
  dayNumber: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.text,
  },
  dayNumberWithPayments: {
    color: colors.primary,
  },
  dayNumberToday: {
    color: colors.primary,
    fontWeight: '700',
  },
  dayNumberSelected: {
    color: colors.card,
  },
  dayAmount: {
    fontSize: 10,
    color: colors.primary,
    marginTop: 2,
  },
  dayAmountSelected: {
    color: colors.card,
  },
  selectedDayContainer: {
    backgroundColor: colors.card,
    margin: 16,
    marginTop: 0,
    borderRadius: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  selectedDayHeader: {
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  selectedDayTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: colors.text,
    marginBottom: 8,
  },
  selectedDayTotal: {
    fontSize: 20,
    fontWeight: '700',
    color: colors.primary,
  },
  selectedDayPayments: {
    padding: 16,
    maxHeight: 400,
  },
  emptySelection: {
    backgroundColor: colors.card,
    margin: 16,
    marginTop: 0,
    padding: 40,
    borderRadius: 12,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  emptySelectionText: {
    fontSize: 16,
    color: colors.textSecondary,
    textAlign: 'center',
  },
});

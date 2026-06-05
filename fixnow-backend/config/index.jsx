import React, { useState, useCallback, useMemo, useEffect } from 'react';
import PropTypes from 'prop-types';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  Pressable,
  Modal,
  TextInput,
  KeyboardAvoidingView,
  Platform,
  Dimensions,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import NetInfo from '@react-native-community/netinfo';
import { COLORS, TYPOGRAPHY, SHADOWS, SPACING, BORDER_RADIUS } from '../../utils/theme';
import Button from '../../components/Button';

const { width: SCREEN_WIDTH } = Dimensions.get('window');

/**
 * Memoized Transaction Item for performance in long lists.
 * 
 * @component
 */
const TransactionItem = React.memo(({ item }) => {
  const isCredit = item.type === 'credit';
  
  return (
    <View style={styles.transactionItem}>
      <View style={[styles.iconBox, { backgroundColor: isCredit ? '#ECFDF5' : '#FEF2F2' }]}>
        <MaterialIcons 
          name={isCredit ? 'add-card' : 'payments'} 
          size={20} 
          color={isCredit ? COLORS.successGreen : COLORS.errorRed} 
        />
      </View>
      <View style={styles.transactionDetails}>
        <Text style={styles.transactionTitle}>{item.title}</Text>
        <Text style={styles.transactionDate}>{item.date}</Text>
      </View>
      <View style={styles.amountContainer}>
        <Text style={[styles.amountText, { color: isCredit ? COLORS.successGreen : COLORS.textPrimary }]}>
          {isCredit ? '+' : '-'} ₹{item.amount}
        </Text>
        <Text style={styles.statusText}>{item.status}</Text>
      </View>
    </View>
  );
});

TransactionItem.propTypes = {
  item: PropTypes.shape({
    id: PropTypes.string.isRequired,
    title: PropTypes.string.isRequired,
    date: PropTypes.string.isRequired,
    amount: PropTypes.number.isRequired,
    type: PropTypes.oneOf(['credit', 'debit']).isRequired,
    status: PropTypes.string.isRequired,
  }).isRequired,
};

/**
 * WalletScreen component managing balance, transactions, and deposit workflow.
 * 
 * @component
 */
const WalletScreen = () => {
  const insets = useSafeAreaInsets();
  const [modalVisible, setModalVisible] = useState(false);
  const [amount, setAmount] = useState('');
  const [isAddingMoney, setIsAddingMoney] = useState(false);
  const [isLoadingTransactions, setIsLoadingTransactions] = useState(true);
  const [isErrorTransactions, setIsErrorTransactions] = useState(false);
  const [isOnline, setIsOnline] = useState(true);

  const mockTransactions = useMemo(() => [
    { id: '1', title: 'Added to Wallet', date: '24 May, 2024 • 10:30 AM', amount: 500, type: 'credit', status: 'Success' },
    { id: '2', title: 'Paid for Fan Repair', date: '22 May, 2024 • 04:15 PM', amount: 350, type: 'debit', status: 'Success' },
    { id: '3', title: 'Refund - Cancelled Booking', date: '20 May, 2024 • 09:00 AM', amount: 150, type: 'credit', status: 'Success' },
    { id: '4', title: 'Paid for AC Service', date: '15 May, 2024 • 11:45 AM', amount: 1200, type: 'debit', status: 'Success' },
  ], []);
  const [transactions, setTransactions] = useState([]);

  const fetchData = useCallback(() => {
    setIsLoadingTransactions(true);
    setIsErrorTransactions(false);
    setTimeout(() => {
      const success = Math.random() > 0.1;
      if (success) {
        setTransactions(mockTransactions);
      } else {
        setIsErrorTransactions(true);
      }
      setIsLoadingTransactions(false);
    }, 1500);
  }, [mockTransactions]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  useEffect(() => {
    const unsubscribe = NetInfo.addEventListener(state => {
      setIsOnline(state.isConnected);
    });
    return () => unsubscribe();
  }, []);

  const handleAddMoney = useCallback(async () => {
    if (!amount || isNaN(amount) || !isOnline) return;
    setIsAddingMoney(true);
    await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    setTimeout(() => {
      setTransactions(prev => [{
        id: Date.now().toString(),
        title: `Added ₹${amount} to Wallet`,
        date: new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }),
        amount: parseFloat(amount),
        type: 'credit',
        status: 'Success'
      }, ...prev]);
      setIsAddingMoney(false);
      setModalVisible(false);
      setAmount('');
    }, 1500);
  }, [amount, isOnline]);

  const renderHeader = () => (
    <View style={styles.header}>
      <LinearGradient colors={['#2563EB', '#1D4ED8']} style={styles.balanceCard}>
        <View>
          <Text style={styles.balanceLabel}>Total Balance</Text>
          <Text style={styles.balanceAmount}>₹1,245.50</Text>
        </View>
        <Pressable 
          style={[styles.addMoneyBtn, !isOnline && styles.disabledAddMoneyBtn]}
          onPress={() => isOnline && setModalVisible(true)}
          disabled={!isOnline}
        >
          <MaterialIcons name="add" size={20} color={COLORS.primaryBlue} />
          <Text style={styles.addMoneyText}>Add Money</Text>
        </Pressable>
      </LinearGradient>
      <View style={styles.historyHeader}>
        <Text style={styles.historyTitle}>Transaction History</Text>
      </View>
    </View>
  );

  if (isLoadingTransactions && transactions.length === 0) {
    return (
      <SafeAreaView style={styles.container} edges={['top']}>
        {renderHeader()}
        <View style={styles.centeredMessage}><ActivityIndicator size="large" color={COLORS.primaryBlue} /></View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <FlatList
        data={transactions}
        renderItem={({ item }) => <TransactionItem item={item} />}
        keyExtractor={(item) => item.id}
        ListHeaderComponent={renderHeader}
        contentContainerStyle={styles.listContent}
        ListEmptyComponent={
          <View style={styles.emptyContainer}>
            <MaterialIcons name="history" size={64} color="#E5E7EB" />
            <Text style={styles.emptyText}>{isOnline ? 'No transactions yet.' : 'You are offline.'}</Text>
          </View>
        }
      />
      <Modal visible={modalVisible} transparent animationType="slide">
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Add Money</Text>
              <Pressable onPress={() => setModalVisible(false)}><MaterialIcons name="close" size={24} /></Pressable>
            </View>
            <TextInput style={styles.amountInput} placeholder="₹ 0.00" keyboardType="numeric" value={amount} onChangeText={setAmount} />
            <Button label="Proceed to Pay" onPress={handleAddMoney} isLoading={isAddingMoney} isDisabled={!amount || !isOnline} fullWidth />
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  listContent: { paddingBottom: 100 },
  header: { padding: SPACING.md },
  balanceCard: { padding: 24, borderRadius: BORDER_RADIUS.xl, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', ...SHADOWS.medium },
  balanceLabel: { ...TYPOGRAPHY.caption, color: 'rgba(255,255,255,0.8)' },
  balanceAmount: { ...TYPOGRAPHY.h1, color: COLORS.white },
  addMoneyBtn: { backgroundColor: COLORS.white, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 10, borderRadius: BORDER_RADIUS.md },
  disabledAddMoneyBtn: { opacity: 0.6 },
  addMoneyText: { ...TYPOGRAPHY.button, fontSize: 14, color: COLORS.primaryBlue, marginLeft: 4 },
  historyHeader: { marginTop: SPACING.lg, marginBottom: SPACING.sm },
  historyTitle: { ...TYPOGRAPHY.h3, color: COLORS.textPrimary },
  transactionItem: { flexDirection: 'row', alignItems: 'center', backgroundColor: COLORS.white, padding: 16, marginHorizontal: SPACING.md, marginBottom: 12, borderRadius: BORDER_RADIUS.lg, ...SHADOWS.small },
  iconBox: { width: 44, height: 44, borderRadius: 22, justifyContent: 'center', alignItems: 'center' },
  transactionDetails: { flex: 1, marginLeft: 12 },
  transactionTitle: { ...TYPOGRAPHY.body, fontFamily: 'Poppins_600SemiBold' },
  transactionDate: { ...TYPOGRAPHY.caption, color: COLORS.textSecondary },
  amountContainer: { alignItems: 'flex-end' },
  amountText: { ...TYPOGRAPHY.body, fontFamily: 'Poppins_700Bold' },
  statusText: { ...TYPOGRAPHY.caption, fontSize: 10, color: COLORS.textSecondary },
  emptyContainer: { alignItems: 'center', marginTop: 60 },
  emptyText: { ...TYPOGRAPHY.body, color: COLORS.textSecondary, marginTop: 12 },
  centeredMessage: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  modalContent: { backgroundColor: COLORS.white, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 24 },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 },
  modalTitle: { ...TYPOGRAPHY.h2 },
  amountInput: { ...TYPOGRAPHY.h1, borderBottomWidth: 2, borderBottomColor: COLORS.primaryBlue, marginBottom: 24, paddingBottom: 8 },
});

export default WalletScreen;
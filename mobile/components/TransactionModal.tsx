import React, { useState, useEffect } from 'react';
import { View, Text, Modal, Pressable, TextInput, ScrollView, Platform, ActivityIndicator } from 'react-native';
import * as Haptics from 'expo-haptics';
import { MaterialIcons, Ionicons } from '@expo/vector-icons';
import DateTimePicker from '@react-native-community/datetimepicker';
import api from '../services/api';
import { Account, CreditCard, ACCOUNT_TYPE_LABELS, type Transaction } from '../types';
import { formatCurrencyAmount, formatCurrencyInput } from '../utils/currencyUtils';
import { useCurrency } from '../context/CurrencyContext';
import { useTransactionSave } from './transactions/useTransactionSave';
import { styles } from './transactions/transactionModalStyles';
import { TransactionCategoryPicker, type TransactionCategory } from './transactions/TransactionCategoryPicker';

type EditableTransaction = Omit<Transaction, 'type'> & {
    type: Transaction['type'] | 'TRANSFER';
    destinationAccountId?: string;
    sharedWithEmail?: string;
};

interface TransactionModalProps {
    visible: boolean;
    onClose: () => void;
    onSuccess: () => void;
    initialType?: 'INCOME' | 'EXPENSE';
    transactionToEdit?: EditableTransaction | null;
}

export default function TransactionModal({ visible, onClose, onSuccess, initialType = 'EXPENSE', transactionToEdit }: TransactionModalProps) {
    const [accounts, setAccounts] = useState<Account[]>([]);
    const [creditCards, setCreditCards] = useState<CreditCard[]>([]);

    // Form State
    const [description, setDescription] = useState('');
    const [amount, setAmount] = useState('');
    const [type, setType] = useState<'INCOME' | 'EXPENSE' | 'TRANSFER'>(initialType);
    const [category, setCategory] = useState('');
    const [date, setDate] = useState(new Date());
    const [isFixed, setIsFixed] = useState(false);
    const [showDatePicker, setShowDatePicker] = useState(false);
    const [accountId, setAccountId] = useState('');
    const [destinationAccountId, setDestinationAccountId] = useState('');
    const [creditCardId, setCreditCardId] = useState('');
    const [isCategoryOpen, setIsCategoryOpen] = useState(false);
    const [isAccountOpen, setIsAccountOpen] = useState(false);
    const [isDestinationAccountOpen, setIsDestinationAccountOpen] = useState(false);
    const [isCreditCardOpen, setIsCreditCardOpen] = useState(false);
    const [sharedWithEmail, setSharedWithEmail] = useState('');

    const [categories, setCategories] = useState<TransactionCategory[]>([]);
    const [selectedCategory, setSelectedCategory] = useState<TransactionCategory | null>(null);
    const { locale } = useCurrency();

    // Reset form when modal opens or type changes
    useEffect(() => {
        if (visible) {
            if (transactionToEdit) {
                setDescription(transactionToEdit.description || '');
                setAmount(formatCurrencyAmount(transactionToEdit.amount, locale));
                setCategory(transactionToEdit.category?.name || transactionToEdit.categoryLegacy || '');
                setSelectedCategory(transactionToEdit.category || null);
                setDate(new Date(transactionToEdit.date));
                setIsFixed(transactionToEdit.isFixed || false);
                setType(transactionToEdit.type || initialType);
                setAccountId(transactionToEdit.accountId || '');
                setDestinationAccountId(transactionToEdit.destinationAccountId || '');
                setCreditCardId(transactionToEdit.creditCardId || '');
                setSharedWithEmail(transactionToEdit.sharedWithEmail || '');
            } else {
                setDescription('');
                setAmount('');
                setCategory('');
                setSelectedCategory(null);
                setDate(new Date());
                setIsFixed(false);
                setType(initialType);
                setAccountId('');
                setDestinationAccountId('');
                setCreditCardId('');
                setSharedWithEmail('');
            }
            setIsCategoryOpen(false);
            setIsAccountOpen(false);
            setIsDestinationAccountOpen(false);
            setIsCreditCardOpen(false);

            // Fetch data (keep as is to ensure dropdowns have latest info)
            Promise.all([
                api.get('/accounts'),
                api.get('/credit-cards'),
                api.get('/categories')
            ]).then(([accs, ccs, cats]) => {
                setAccounts(accs.data);
                setCreditCards(ccs.data);
                setCategories(cats.data);
            }).catch(console.error);
        }
    }, [visible, initialType, transactionToEdit, locale]);

    // Reset category if type changes
    useEffect(() => {
        if (!visible) return;
        if (selectedCategory && selectedCategory.type !== type) {
            setCategory('');
            setSelectedCategory(null);
        }
    }, [type]);

    const getSelectedAccountName = () => {
        const acc = accounts.find(a => a.id === accountId);
        return acc ? `${acc.name} (${ACCOUNT_TYPE_LABELS[acc.type as string] || acc.type})` : '';
    };

    const getSelectedDestinationAccountName = () => {
        const acc = accounts.find(a => a.id === destinationAccountId);
        return acc ? `${acc.name} (${ACCOUNT_TYPE_LABELS[acc.type as string] || acc.type})` : '';
    };

    const getSelectedCreditCardName = () => {
        const cc = creditCards.find(c => c.id === creditCardId);
        return cc ? cc.name : '';
    };

    const { loading, handleSave } = useTransactionSave({
        description, amount, type, category, selectedCategoryId: selectedCategory?.id,
        date, isFixed, accountId, destinationAccountId, creditCardId, sharedWithEmail,
        transactionToEdit, onSuccess, onClose,
    });

    const onChangeDate = (_event: unknown, selectedDate?: Date) => {
        const currentDate = selectedDate || date;
        setShowDatePicker(Platform.OS === 'ios');
        setDate(currentDate);
    };

    return (
        <Modal
            animationType="slide"
            transparent={true}
            visible={visible}
            onRequestClose={onClose}
        >
            <View style={styles.overlay}>
                <View style={styles.modalContent}>
                    <View style={styles.header}>
                        <View>
                            <Text style={styles.headerTitle}>{transactionToEdit ? 'Editar Lançamento' : 'Novo Lançamento'}</Text>
                            <Text style={styles.headerSubtitle}>{transactionToEdit ? 'Atualize os dados da movimentação' : 'Registre sua movimentação'}</Text>
                        </View>
                        <Pressable
                            onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); onClose(); }}
                            android_ripple={{ color: 'rgba(0,0,0,0.1)', borderless: true, radius: 24 }}
                            style={styles.closeButton}
                        >
                            <MaterialIcons name="close" size={24} color="#64748b" />
                        </Pressable>
                    </View>

                    <ScrollView style={styles.scrollView} contentContainerStyle={styles.scrollContent}>
                        {/* Type Toggle */}
                        <View style={styles.toggleContainer}>
                            <Pressable
                                onPress={() => { setType('EXPENSE'); Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); }}
                                style={[styles.toggleButton, type === 'EXPENSE' && styles.toggleButtonActive]}
                            >
                                <Text style={[styles.toggleText, type === 'EXPENSE' ? styles.textExpense : styles.textInactive]}>Despesa</Text>
                            </Pressable>
                            <Pressable
                                onPress={() => { setType('INCOME'); Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); }}
                                style={[styles.toggleButton, type === 'INCOME' && styles.toggleButtonActive]}
                            >
                                <Text style={[styles.toggleText, type === 'INCOME' ? styles.textIncome : styles.textInactive]}>Receita</Text>
                            </Pressable>
                            <Pressable
                                onPress={() => { setType('TRANSFER'); Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); }}
                                style={[styles.toggleButton, type === 'TRANSFER' && styles.toggleButtonActive]}
                            >
                                <Text style={[styles.toggleText, type === 'TRANSFER' ? styles.textTransfer : styles.textInactive]}>Transf.</Text>
                            </Pressable>
                        </View>

                        <View style={styles.inputSection}>
                            <Text style={styles.sectionLabel}>Descrição</Text>
                            <TextInput
                                value={description}
                                onChangeText={setDescription}
                                placeholder={type === 'TRANSFER' ? "Ex: Para a poupança..." : "Ex: Aluguel, Salário..."}
                                style={styles.input}
                            />
                        </View>

                        <View style={styles.row}>
                            <View style={[styles.inputSection, { flex: 1 }]}>
                                <Text style={styles.sectionLabel}>Valor (R$)</Text>
                                <TextInput
                                    value={amount}
                                    onChangeText={(text) => setAmount(formatCurrencyInput(text, locale))}
                                    keyboardType="numeric"
                                    placeholder="0,00"
                                    style={[styles.input, styles.amountInput]}
                                />
                            </View>
                            <View style={[styles.inputSection, { flex: 1 }]}>
                                <Text style={styles.sectionLabel}>Data</Text>
                                <View style={styles.datePickerWrapper}>
                                    <Pressable
                                        onPress={() => { setShowDatePicker(true); Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); }}
                                        android_ripple={{ color: 'rgba(0,0,0,0.1)' }}
                                        style={styles.datePickerButton}
                                    >
                                        <Text style={styles.dateText}>{date.toLocaleDateString()}</Text>
                                    </Pressable>
                                </View>
                            </View>
                        </View>

                        {showDatePicker && (
                            <DateTimePicker
                                testID="dateTimePicker"
                                value={date}
                                mode="date"
                                is24Hour={true}
                                display="default"
                                onChange={onChangeDate}
                            />
                        )}

                        {type !== 'TRANSFER' && (
                            <TransactionCategoryPicker
                                category={category}
                                categories={categories}
                                type={type}
                                isCategoryOpen={isCategoryOpen}
                                setIsCategoryOpen={setIsCategoryOpen}
                                onSelect={(category) => {
                                    setCategory(category.name);
                                    setSelectedCategory(category);
                                }}
                            />
                        )}

                        {/* Conta Habitual / Conta de Origem */}
                        <View style={styles.inputSection}>
                            <Text style={styles.sectionLabel}>{type === 'TRANSFER' ? 'Conta de Origem' : 'Conta Habitual'}</Text>
                            <Pressable
                                onPress={() => { setIsAccountOpen(true); Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); }}
                                style={[styles.selectInput, isAccountOpen && styles.selectInputActive]}
                            >
                                <View style={styles.selectInputContent}>
                                    <View style={styles.selectInputLabelRow}>
                                        <MaterialIcons
                                            name="account-balance"
                                            size={18}
                                            color={accountId ? '#4f46e5' : '#94a3b8'}
                                        />
                                        <Text style={[styles.selectInputText, !accountId && styles.selectInputPlaceholder]}>
                                            {accountId ? getSelectedAccountName() : 'Selecione uma conta'}
                                        </Text>
                                    </View>
                                    <MaterialIcons
                                        name={isAccountOpen ? "expand-less" : "expand-more"}
                                        size={24}
                                        color="#64748b"
                                    />
                                </View>
                            </Pressable>
                            {isAccountOpen && (
                                <Modal visible={isAccountOpen} transparent animationType="fade" onRequestClose={() => setIsAccountOpen(false)}>
                                    <View style={{ flex: 1, backgroundColor: 'rgba(15, 23, 42, 0.4)', justifyContent: 'center', padding: 24 }}>
                                        <View style={{ backgroundColor: 'white', borderRadius: 32, padding: 16, maxHeight: '80%' }}>
                                            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, paddingHorizontal: 8 }}>
                                                <Text style={{ fontSize: 18, fontWeight: '900', color: '#1e293b' }}>{type === 'TRANSFER' ? 'Escolher Conta de Origem' : 'Escolher Conta'}</Text>
                                                <Pressable onPress={() => setIsAccountOpen(false)} style={{ padding: 4 }}>
                                                    <MaterialIcons name="close" size={24} color="#94a3b8" />
                                                </Pressable>
                                            </View>
                                            <ScrollView showsVerticalScrollIndicator={false}>
                                                {accounts.map(acc => (
                                                    <Pressable
                                                        key={acc.id}
                                                        onPress={() => {
                                                            setAccountId(acc.id === accountId ? '' : acc.id);
                                                            setIsAccountOpen(false);
                                                            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                                                        }}
                                                        style={{
                                                            flexDirection: 'row',
                                                            alignItems: 'center',
                                                            padding: 16,
                                                            backgroundColor: accountId === acc.id ? '#f1f5f9' : 'transparent',
                                                            borderRadius: 16,
                                                            borderWidth: 1,
                                                            borderColor: accountId === acc.id ? '#e2e8f0' : 'transparent',
                                                            marginBottom: 8,
                                                        }}
                                                    >
                                                        <MaterialIcons
                                                            name="account-balance"
                                                            size={22}
                                                            color={accountId === acc.id ? '#4f46e5' : '#94a3b8'}
                                                            style={{ marginRight: 14 }}
                                                        />
                                                        <Text style={{ fontSize: 16, fontWeight: '700', color: accountId === acc.id ? '#4f46e5' : '#475569', flex: 1 }}>{acc.name}</Text>
                                                        <Text style={{ fontSize: 12, fontWeight: '600', color: accountId === acc.id ? '#4f46e5' : '#94a3b8', marginRight: 8 }}>{ACCOUNT_TYPE_LABELS[acc.type as string] || acc.type}</Text>
                                                        {accountId === acc.id && <MaterialIcons name="check" size={20} color="#4f46e5" />}
                                                    </Pressable>
                                                ))}
                                            </ScrollView>
                                        </View>
                                    </View>
                                </Modal>
                            )}
                        </View>

                        {/* Cartão (Opcional) */}
                        {type === 'EXPENSE' && (
                            <View style={styles.inputSection}>
                                <Text style={styles.sectionLabel}>Cartão (Opcional)</Text>
                                <Pressable
                                    onPress={() => { setIsCreditCardOpen(true); Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); }}
                                    style={[styles.selectInput, isCreditCardOpen && styles.selectInputActive]}
                                >
                                    <View style={styles.selectInputContent}>
                                        <View style={styles.selectInputLabelRow}>
                                            <MaterialIcons
                                                name="credit-card"
                                                size={18}
                                                color={creditCardId ? '#9333ea' : '#94a3b8'}
                                            />
                                            <Text style={[styles.selectInputText, !creditCardId && styles.selectInputPlaceholder]}>
                                                {creditCardId ? getSelectedCreditCardName() : 'Nenhum (Débito)'}
                                            </Text>
                                        </View>
                                        <MaterialIcons
                                            name={isCreditCardOpen ? "expand-less" : "expand-more"}
                                            size={24}
                                            color="#64748b"
                                        />
                                    </View>
                                </Pressable>
                                {isCreditCardOpen && (
                                    <Modal visible={isCreditCardOpen} transparent animationType="fade" onRequestClose={() => setIsCreditCardOpen(false)}>
                                        <View style={{ flex: 1, backgroundColor: 'rgba(15, 23, 42, 0.4)', justifyContent: 'center', padding: 24 }}>
                                            <View style={{ backgroundColor: 'white', borderRadius: 32, padding: 16, maxHeight: '80%' }}>
                                                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, paddingHorizontal: 8 }}>
                                                    <Text style={{ fontSize: 18, fontWeight: '900', color: '#1e293b' }}>Escolher Cartão</Text>
                                                    <Pressable onPress={() => setIsCreditCardOpen(false)} style={{ padding: 4 }}>
                                                        <MaterialIcons name="close" size={24} color="#94a3b8" />
                                                    </Pressable>
                                                </View>
                                                <ScrollView showsVerticalScrollIndicator={false}>
                                                    {/* Nenhum (Débito) option */}
                                                    <Pressable
                                                        onPress={() => {
                                                            setCreditCardId('');
                                                            setIsCreditCardOpen(false);
                                                            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                                                        }}
                                                        style={{
                                                            flexDirection: 'row',
                                                            alignItems: 'center',
                                                            padding: 16,
                                                            backgroundColor: !creditCardId ? '#f1f5f9' : 'transparent',
                                                            borderRadius: 16,
                                                            borderWidth: 1,
                                                            borderColor: !creditCardId ? '#e2e8f0' : 'transparent',
                                                            marginBottom: 8,
                                                        }}
                                                    >
                                                        <MaterialIcons name="block" size={22} color={!creditCardId ? '#64748b' : '#94a3b8'} style={{ marginRight: 14 }} />
                                                        <Text style={{ fontSize: 16, fontWeight: '700', color: !creditCardId ? '#475569' : '#475569', flex: 1 }}>Nenhum (Débito)</Text>
                                                        {!creditCardId && <MaterialIcons name="check" size={20} color="#4f46e5" />}
                                                    </Pressable>
                                                    {creditCards.map(cc => (
                                                        <Pressable
                                                            key={cc.id}
                                                            onPress={() => {
                                                                setCreditCardId(cc.id === creditCardId ? '' : cc.id);
                                                                setIsCreditCardOpen(false);
                                                                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                                                            }}
                                                            style={{
                                                                flexDirection: 'row',
                                                                alignItems: 'center',
                                                                padding: 16,
                                                                backgroundColor: creditCardId === cc.id ? '#f1f5f9' : 'transparent',
                                                                borderRadius: 16,
                                                                borderWidth: 1,
                                                                borderColor: creditCardId === cc.id ? '#e2e8f0' : 'transparent',
                                                                marginBottom: 8,
                                                            }}
                                                        >
                                                            <MaterialIcons name="credit-card" size={22} color={creditCardId === cc.id ? '#9333ea' : '#94a3b8'} style={{ marginRight: 14 }} />
                                                            <Text style={{ fontSize: 16, fontWeight: '700', color: creditCardId === cc.id ? '#9333ea' : '#475569', flex: 1 }}>{cc.name}</Text>
                                                            {creditCardId === cc.id && <MaterialIcons name="check" size={20} color="#9333ea" />}
                                                        </Pressable>
                                                    ))}
                                                </ScrollView>
                                            </View>
                                        </View>
                                    </Modal>
                                )}
                            </View>
                        )}

                        {/* Conta de Destino */}
                        {type === 'TRANSFER' && (
                            <View style={styles.inputSection}>
                                <Text style={styles.sectionLabel}>Conta de Destino</Text>
                                <Pressable
                                    onPress={() => { setIsDestinationAccountOpen(true); Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); }}
                                    style={[styles.selectInput, isDestinationAccountOpen && styles.selectInputActive]}
                                >
                                    <View style={styles.selectInputContent}>
                                        <View style={styles.selectInputLabelRow}>
                                            <MaterialIcons
                                                name="account-balance"
                                                size={18}
                                                color={destinationAccountId ? '#10b981' : '#94a3b8'}
                                            />
                                            <Text style={[styles.selectInputText, !destinationAccountId && styles.selectInputPlaceholder]}>
                                                {destinationAccountId ? getSelectedDestinationAccountName() : 'Selecione a conta destino'}
                                            </Text>
                                        </View>
                                        <MaterialIcons
                                            name={isDestinationAccountOpen ? "expand-less" : "expand-more"}
                                            size={24}
                                            color="#64748b"
                                        />
                                    </View>
                                </Pressable>
                                {isDestinationAccountOpen && (
                                    <Modal visible={isDestinationAccountOpen} transparent animationType="fade" onRequestClose={() => setIsDestinationAccountOpen(false)}>
                                        <View style={{ flex: 1, backgroundColor: 'rgba(15, 23, 42, 0.4)', justifyContent: 'center', padding: 24 }}>
                                            <View style={{ backgroundColor: 'white', borderRadius: 32, padding: 16, maxHeight: '80%' }}>
                                                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, paddingHorizontal: 8 }}>
                                                    <Text style={{ fontSize: 18, fontWeight: '900', color: '#1e293b' }}>Escolher Conta de Destino</Text>
                                                    <Pressable onPress={() => setIsDestinationAccountOpen(false)} style={{ padding: 4 }}>
                                                        <MaterialIcons name="close" size={24} color="#94a3b8" />
                                                    </Pressable>
                                                </View>
                                                <ScrollView showsVerticalScrollIndicator={false}>
                                                    {accounts.map(acc => (
                                                        <Pressable
                                                            key={acc.id}
                                                            onPress={() => {
                                                                setDestinationAccountId(acc.id === destinationAccountId ? '' : acc.id);
                                                                setIsDestinationAccountOpen(false);
                                                                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                                                            }}
                                                            style={{
                                                                flexDirection: 'row',
                                                                alignItems: 'center',
                                                                padding: 16,
                                                                backgroundColor: destinationAccountId === acc.id ? '#f1f5f9' : 'transparent',
                                                                borderRadius: 16,
                                                                borderWidth: 1,
                                                                borderColor: destinationAccountId === acc.id ? '#e2e8f0' : 'transparent',
                                                                marginBottom: 8,
                                                            }}
                                                        >
                                                            <MaterialIcons
                                                                name="account-balance"
                                                                size={22}
                                                                color={destinationAccountId === acc.id ? '#10b981' : '#94a3b8'}
                                                                style={{ marginRight: 14 }}
                                                            />
                                                            <Text style={{ fontSize: 16, fontWeight: '700', color: destinationAccountId === acc.id ? '#10b981' : '#475569', flex: 1 }}>{acc.name}</Text>
                                                            <Text style={{ fontSize: 12, fontWeight: '600', color: destinationAccountId === acc.id ? '#10b981' : '#94a3b8', marginRight: 8 }}>{ACCOUNT_TYPE_LABELS[acc.type as string] || acc.type}</Text>
                                                            {destinationAccountId === acc.id && <MaterialIcons name="check" size={20} color="#10b981" />}
                                                        </Pressable>
                                                    ))}
                                                </ScrollView>
                                            </View>
                                        </View>
                                    </Modal>
                                )}
                            </View>
                        )}

                        <View style={styles.fixedToggleWrapper}>
                            <Pressable
                                onPress={() => { setIsFixed(!isFixed); Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); }}
                                android_ripple={{ color: 'rgba(0,0,0,0.1)' }}
                                style={styles.fixedToggle}
                            >
                                <View style={[styles.checkbox, isFixed && styles.checkboxActive]}>
                                    {isFixed && <MaterialIcons name="check" size={16} color="white" />}
                                </View>
                                <View>
                                    <Text style={styles.fixedTitle}>Lançamento Fixo</Text>
                                    <Text style={styles.fixedSubtitle}>Repetir automaticamente todos os meses</Text>
                                </View>
                            </Pressable>
                        </View>

                        <View style={styles.inputSection}>
                            <Text style={styles.sectionLabel}>Vincular com amigo (E-mail)</Text>
                            <TextInput
                                value={sharedWithEmail}
                                onChangeText={setSharedWithEmail}
                                keyboardType="email-address"
                                placeholder="Ex: amigo@email.com"
                                style={styles.input}
                                autoCapitalize="none"
                            />
                            <View style={styles.shareHint}>
                                <MaterialIcons name="auto-awesome" size={12} color="#6366f1" />
                                <Text style={styles.shareHintText}>
                                    Seu amigo receberá um convite para aceitar este lançamento como {type === 'EXPENSE' ? 'Receita' : 'Despesa'}.
                                </Text>
                            </View>
                        </View>
                    </ScrollView>

                    <View style={styles.footer}>
                        <View style={[
                            styles.saveButtonContainer,
                            type === 'EXPENSE' ? styles.bgExpense : type === 'INCOME' ? styles.bgIncome : styles.bgTransfer,
                            loading && styles.loadingOpacity
                        ]}>
                            <Pressable
                                onPress={handleSave}
                                disabled={loading}
                                android_ripple={{ color: 'rgba(255,255,255,0.3)' }}
                                style={styles.saveButton}
                            >
                                {loading ? (
                                    <ActivityIndicator color="white" />
                                ) : (
                                    <Text style={styles.saveButtonText}>
                                        {transactionToEdit ? 'Salvar Alterações' :
                                            type === 'TRANSFER' ? 'Confirmar Transferência' :
                                                `Confirmar ${type === 'EXPENSE' ? 'Despesa' : 'Receita'}`}
                                    </Text>
                                )}
                            </Pressable>
                        </View>
                    </View>
                </View>
            </View>
        </Modal>
    );
}

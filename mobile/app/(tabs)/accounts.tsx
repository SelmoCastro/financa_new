import React, { useState, useCallback, useEffect, useRef } from 'react';
import {
    View, Text, ScrollView, RefreshControl, Alert,
    Pressable, StyleSheet, ActivityIndicator, Linking, DeviceEventEmitter
} from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useFocusEffect } from 'expo-router';
import api from '../../services/api';
import { parseCurrencyToNumber, formatCurrencyAmount, formatCurrencyInput } from '../../utils/currencyUtils';
import { Account, CreditCard } from '../../types';
import { BankIcon } from '../../components/BankIcon';
import { useCurrency } from '../../context/CurrencyContext';
import { useLanguage } from '../../context/LanguageContext';
import { useAuth } from '../../context/AuthContext';
import { useOfflineActionGuard } from '../../hooks/useOfflineActionGuard';
import { invoiceService, InvoiceDTO } from '../../services/invoiceService';
import { creditCardService, CreditCardInstallmentDTO } from '../../services/creditCardService';
import { offlineTransactionQueue } from '../../services/offlineTransactionQueue';
import { AccountFormModal, CreditCardFormModal } from '../../components/accounts/AccountFormModals';
import { CardInvoiceSection } from '../../components/accounts/CardInvoiceSection';
import { InstallmentPurchaseModal, type PurchaseCategory } from '../../components/accounts/InstallmentPurchaseModal';
import { ACCOUNT_TYPE_LABELS, BANKS } from '../../components/accounts/accountOptions';



export default function AccountsScreen() {
    const [accounts, setAccounts] = useState<Account[]>([]);
    const [creditCards, setCreditCards] = useState<CreditCard[]>([]);
    const [loading, setLoading] = useState(true);
    const { formatCurrency, locale } = useCurrency();
    const { t, language } = useLanguage();
    const { user } = useAuth();
    const { ensureOnline } = useOfflineActionGuard();
    const accountTypeLabels = React.useMemo<Record<string, string>>(() => (
        language === 'en'
            ? {
                CHECKING: 'Checking',
                SAVINGS: 'Savings',
                INVESTMENT: 'Investments',
                CASH: 'Cash',
                OTHER: 'Other',
            }
            : ACCOUNT_TYPE_LABELS
    ), [language]);
    const isFree = user?.plan !== 'premium';
    const isAccountLimitReached = isFree && accounts.length >= 1;
    const [invoiceData, setInvoiceData] = useState<Record<string, InvoiceDTO | null>>({});

    // Criação
    const [createModal, setCreateModal] = useState(false);
    const [saving, setSaving] = useState(false);
    const [name, setName] = useState(BANKS[0]);
    const [type, setType] = useState('CHECKING');
    const [balance, setBalance] = useState('0,00');

    // Edição
    const [editModal, setEditModal] = useState(false);
    const [editAccount, setEditAccount] = useState<Account | null>(null);
    const [editName, setEditName] = useState('');
    const [editType, setEditType] = useState('CHECKING');
    const [editBalance, setEditBalance] = useState('0,00');

    // Cartão de Crédito
    const [ccModal, setCcModal] = useState(false);
    const [editCc, setEditCc] = useState<CreditCard | null>(null);
    const [ccName, setCcName] = useState('');
    const [ccLimit, setCcLimit] = useState('');
    const [ccClosingDay, setCcClosingDay] = useState('');
    const [ccDueDay, setCcDueDay] = useState('');
    const [ccAccountId, setCcAccountId] = useState('');
    const [purchaseCard, setPurchaseCard] = useState<{ card: CreditCard; usedLimit: number } | null>(null);
    const [categories, setCategories] = useState<PurchaseCategory[]>([]);
    const [invoiceRefreshKey, setInvoiceRefreshKey] = useState(0);

    // Parcelas
    const [installments, setInstallments] = useState<Record<string, CreditCardInstallmentDTO[]>>({});

    // Ajustes de saldo por transações offline pendentes (por accountId)
    const [pendingAccountAdjustments, setPendingAccountAdjustments] = useState<Record<string, number>>({});
    const [pendingOfflineTotal, setPendingOfflineTotal] = useState(0);

    const fetchData = useCallback(async () => {
        setLoading(true);
        try {
            const [accRes, ccRes, catRes] = await Promise.allSettled([
                api.get('/accounts'),
                api.get('/credit-cards'),
                api.get('/categories'),
            ]);

            if (accRes.status === 'fulfilled') {
                setAccounts(accRes.value.data);
            }
            if (ccRes.status === 'fulfilled') {
                setCreditCards(ccRes.value.data);
            }
            if (catRes.status === 'fulfilled') {
                setCategories(catRes.value.data || []);
            }

            // Fetch installments for all cards
            try {
                const instRes = await creditCardService.getAllInstallments();
                const instData: CreditCardInstallmentDTO[] = instRes.data || instRes;
                const grouped: Record<string, CreditCardInstallmentDTO[]> = {};
                for (const inst of instData) {
                    if (!grouped[inst.creditCardId]) grouped[inst.creditCardId] = [];
                    grouped[inst.creditCardId].push(inst);
                }
                setInstallments(grouped);
            } catch {
                // Installments may not exist yet or may be offline without cache
            }

            // Calcula ajustes de saldo para transações offline pendentes por conta
            try {
                const pendingTransactions = await offlineTransactionQueue.getPendingOptimisticTransactions();
                const adjustments: Record<string, number> = {};
                let totalPending = 0;
                for (const t of pendingTransactions) {
                    if (!t.pendingSync) continue;
                    const amount = Number(t.amount) || 0;
                    const isExpense = t.type === 'EXPENSE';
                    const signedAmount = isExpense ? -amount : amount;
                    totalPending += signedAmount;
                    if (t.accountId) {
                        adjustments[t.accountId] = (adjustments[t.accountId] || 0) + signedAmount;
                    }
                }
                setPendingAccountAdjustments(adjustments);
                setPendingOfflineTotal(totalPending);
            } catch {
                // Silently fails — pending adjustments are optional UX
            }

            if (accRes.status === 'rejected' && ccRes.status === 'rejected' && catRes.status === 'rejected') {
                throw accRes.reason || ccRes.reason || catRes.reason;
            }
        } catch (error) {
            console.error('Erro ao buscar dados:', error);
            Alert.alert('Erro', 'Não foi possível carregar as contas e cartões.');
        } finally {
            setLoading(false);
        }
    }, []);

    const fetchInvoice = useCallback(async (creditCardId: string) => {
        try {
            const res = await invoiceService.getCurrent(creditCardId);
            setInvoiceData(prev => ({ ...prev, [creditCardId]: res.data }));
        } catch {
            // Invoice might not exist yet — that's OK
            setInvoiceData(prev => ({ ...prev, [creditCardId]: null }));
        }
    }, []);

    useFocusEffect(useCallback(() => { fetchData(); }, [fetchData]));

    // Re-render accounts when offline queue syncs
    useEffect(() => {
        const sub = DeviceEventEmitter.addListener('transactions:offline-queue-synced', () => {
            fetchData();
        });
        return () => sub.remove();
    }, [fetchData]);

    // ---- CRIAR ----
    const openCreate = () => {
        if (isAccountLimitReached) {
            Alert.alert(
                'Plano Gratuito',
                'O plano Free permite apenas 1 conta. Faça upgrade para Premium para criar mais contas.',
                [
                    { text: 'Entendi', style: 'cancel' },
                    { text: 'Ver Premium', onPress: () => Linking.openURL('https://finanzaai.tech/premium') },
                ]
            );
            return;
        }
        setName(BANKS[0]); setType('CHECKING'); setBalance('0,00');
        setCreateModal(true);
    };

    const handleCreate = async () => {
        if (!name.trim()) { Alert.alert('Atenção', 'Informe o nome da conta.'); return; }
        if (!ensureOnline('criar esta conta')) return;
        setSaving(true);
        try {
            await api.post('/accounts', { name: name.trim(), type, balance: parseCurrencyToNumber(balance) });
            setCreateModal(false);
            await fetchData();
        } catch {
            Alert.alert('Erro', 'Não foi possível criar a conta.');
        } finally { setSaving(false); }
    };

    // ---- EDITAR ----
    const openEdit = (acc: Account) => {
        setEditAccount(acc);
        setEditName(acc.name);
        setEditType(acc.type);
        setEditBalance(formatCurrencyAmount(acc.balance, locale));
        setEditModal(true);
    };

    const handleEdit = async () => {
        if (!editName.trim() || !editAccount) return;
        if (!ensureOnline('atualizar esta conta')) return;
        setSaving(true);
        try {
            await api.patch(`/accounts/${editAccount.id}`, {
                name: editName.trim(),
                type: editType,
            });
            setEditModal(false);
            await fetchData();
        } catch {
            Alert.alert('Erro', 'Não foi possível atualizar a conta.');
        } finally { setSaving(false); }
    };

    // ---- EXCLUIR ----
    const handleDelete = (acc: Account) => {
        Alert.alert(
            'Excluir Conta',
            `Deseja excluir a conta "${acc.name}"? Esta ação não pode ser desfeita.`,
            [
                { text: 'Cancelar', style: 'cancel' },
                {
                    text: 'Excluir', style: 'destructive',
                    onPress: async () => {
                        if (!ensureOnline('excluir esta conta')) return;
                        try {
                            await api.delete(`/accounts/${acc.id}`);
                            await fetchData();
                        } catch {
                            Alert.alert('Erro', 'Não foi possível excluir a conta.');
                        }
                    }
                }
            ]
        );
    };

    // ---- CARTÕES DE CRÉDITO ----
    const openCreateCc = () => {
        setEditCc(null);
        setCcName(''); setCcLimit(''); setCcClosingDay(''); setCcDueDay(''); setCcAccountId('');
        setCcModal(true);
    };

    const openEditCc = (card: CreditCard) => {
        setEditCc(card);
        setCcName(card.name);
        setCcLimit(formatCurrencyAmount(card.limit, locale));
        setCcClosingDay(String(card.closingDay));
        setCcDueDay(String(card.dueDay));
        setCcAccountId(card.accountId || '');
        setCcModal(true);
    };

    const handleSaveCc = async () => {
        if (!ccName.trim() || !ccLimit || !ccClosingDay || !ccDueDay) {
            Alert.alert('Atenção', 'Preencha todos os campos do cartão.');
            return;
        }
        if (!ensureOnline(editCc ? 'atualizar este cartão' : 'criar este cartão')) return;
        setSaving(true);
        try {
            const payload = {
                name: ccName.trim(),
                limit: parseCurrencyToNumber(ccLimit),
                closingDay: Number(ccClosingDay),
                dueDay: Number(ccDueDay),
                accountId: ccAccountId || null
            };

            if (editCc) {
                await api.patch(`/credit-cards/${editCc.id}`, payload);
            } else {
                await api.post('/credit-cards', payload);
            }
            setCcModal(false);
            await fetchData();
        } catch {
            Alert.alert('Erro', 'Não foi possível salvar o cartão.');
        } finally { setSaving(false); }
    };

    const handleDeleteCc = (card: CreditCard) => {
        Alert.alert(
            'Excluir Cartão',
            `Deseja excluir o cartão "${card.name}"? Esta ação não pode ser desfeita.`,
            [
                { text: 'Cancelar', style: 'cancel' },
                {
                    text: 'Excluir', style: 'destructive',
                    onPress: async () => {
                        if (!ensureOnline('excluir este cartão')) return;
                        try {
                            await api.delete(`/credit-cards/${card.id}`);
                            await fetchData();
                        } catch {
                            Alert.alert('Erro', 'Não foi possível excluir o cartão.');
                        }
                    }
                }
            ]
        );
    };

    const totalBalance = accounts.reduce((s, a) => {
        const bal = Number(a.balance);
        const pendingAdj = pendingAccountAdjustments[a.id] || 0;
        return s + (isNaN(bal) ? 0 : bal) + pendingAdj;
    }, 0);

    // Helper: safe number conversion (protects against encrypted strings not yet decrypted)
    const safeNum = (v: any): number => {
        if (v === null || v === undefined) return 0;
        if (typeof v === 'string' && v.startsWith('enc:')) return 0;
        const n = Number(v);
        return isNaN(n) ? 0 : n;
    };

    return (
        <>
            <ScrollView
                className="flex-1 bg-slate-50 dark:bg-slate-950"
                refreshControl={<RefreshControl refreshing={loading} onRefresh={fetchData} />}
            >
                {/* Header */}
                <View className="px-6 pt-6 pb-4 flex-row items-center justify-between">
                    <View>
                        <Text className="text-2xl font-black text-slate-800 dark:text-white">{t('accounts.title')}</Text>
                        <Text className="text-sm text-slate-500 dark:text-slate-400 font-medium mt-1">{t('accounts.subtitle')}</Text>
                    </View>
                    <Pressable onPress={openCreate} style={[styles.addButton, isAccountLimitReached && { opacity: 0.4 }]} android_ripple={{ color: 'rgba(255,255,255,0.3)', borderless: true }}>
                        <MaterialIcons name={isAccountLimitReached ? 'lock' : 'add'} size={24} color="white" />
                    </Pressable>
                </View>

                {/* Saldo Consolidado */}
                <View className="px-6 mb-6">
                    <View className="bg-indigo-600 rounded-[24px] p-6">
                        <View className="flex-row items-center gap-2 mb-3 opacity-90">
                            <MaterialIcons name="account-balance-wallet" size={20} color="white" />
                            <Text className="text-indigo-100 font-medium text-sm">{t('accounts.balance')}</Text>
                        </View>
                        <Text className="text-white text-4xl font-black">
                            {formatCurrency(totalBalance)}
                        </Text>
                        {pendingOfflineTotal !== 0 && (
                            <View className="flex-row items-center gap-1.5 mt-2">
                                <MaterialIcons name="cloud-upload" size={14} color="#a5b4fc" />
                                <Text className="text-indigo-200 text-xs font-medium">
                                    {pendingOfflineTotal > 0 ? '+' : ''}{formatCurrency(pendingOfflineTotal)} {t('accounts.pending').toLowerCase()}{Math.abs(pendingOfflineTotal) !== 1 && language !== 'en' ? 's' : ''}
                                </Text>
                            </View>
                        )}
                    </View>
                </View>

                {isAccountLimitReached && (
                    <View className="px-6 mb-4">
                        <View className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex-row items-center gap-3">
                            <MaterialIcons name="lock-outline" size={20} color="#f59e0b" />
                            <View className="flex-1">
                                <Text className="text-xs font-black text-amber-700 dark:text-amber-300 uppercase tracking-wider">{t('accounts.freeLimit')}</Text>
                                <Text className="text-xs font-medium text-amber-600 mt-1">{t('accounts.freeLimitDesc')}</Text>
                            </View>
                            <Pressable onPress={() => Linking.openURL('https://finanzaai.tech/premium')} className="bg-amber-500 px-3 py-2 rounded-xl">
                                <Text className="text-white text-xs font-black uppercase">{t('accounts.upgrade')}</Text>
                            </Pressable>
                        </View>
                    </View>
                )}

                {/* Contas */}
                <View className="px-6 mb-8">
                    <Text className="text-sm font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest mb-4">{t('accounts.yourAccounts')}</Text>
                    {accounts.length === 0 && !loading && (
                        <Pressable onPress={openCreate} style={styles.emptyCard}>
                            <MaterialIcons name="add-circle-outline" size={32} color="#a5b4fc" />
                            <Text style={styles.emptyText}>{t('accounts.noAccounts')}</Text>
                        </Pressable>
                    )}
                    {accounts.map(acc => (
                        <View key={acc.id} className="bg-white dark:bg-slate-900 p-5 rounded-2xl mb-3 border border-slate-100 dark:border-slate-800 shadow-sm">
                            <View className="flex-row justify-between items-center">
                                <View className="flex-row items-center gap-4 flex-1">
                                    <BankIcon name={acc.name} type={acc.type} size={48} />
                                    <View className="flex-1">
                                        <Text className="text-base font-bold text-slate-800 dark:text-white">{acc.name}</Text>
                                        <Text className="text-xs font-medium text-slate-400 dark:text-slate-500">{accountTypeLabels[acc.type] ?? acc.type}</Text>
                                    </View>
                                </View>
                                <View className="items-end mr-4">
                                    <Text className="text-base font-black text-slate-800 dark:text-white">
                                        {formatCurrency((Number(acc.balance) || 0) + (pendingAccountAdjustments[acc.id] || 0))}
                                    </Text>
                                    {pendingAccountAdjustments[acc.id] != null && pendingAccountAdjustments[acc.id] !== 0 && (
                                        <Text className="text-[10px] font-bold text-amber-600 uppercase mt-0.5">{t('accounts.pending')}</Text>
                                    )}
                                </View>
                            </View>
                            {/* Ações */}
                            {isAccountLimitReached && (
                                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginBottom: 8 }}>
                                    <MaterialIcons name="lock-outline" size={14} color="#f59e0b" />
                                    <Text style={{ fontSize: 11, fontWeight: '700', color: '#f59e0b', textTransform: 'uppercase', letterSpacing: 0.5 }}>{t('accounts.readOnly')}</Text>
                                </View>
                            )}
                            <View style={styles.actionRow}>
                                <Pressable onPress={() => { if (isAccountLimitReached) { Alert.alert('Plano Gratuito', 'Edição disponível apenas no plano Premium.', [{ text: 'Entendi' }, { text: 'Ver Premium', onPress: () => Linking.openURL('https://finanzaai.tech/premium') }]); return; } openEdit(acc); }} style={[styles.btnEdit, isAccountLimitReached && { opacity: 0.4 }]} android_ripple={{ color: '#e0e7ff' }}>
                                    <MaterialIcons name="edit" size={16} color="#4f46e5" />
                                    <Text style={styles.btnEditText}>{t('accounts.edit')}</Text>
                                </Pressable>
                                <Pressable onPress={() => { if (isAccountLimitReached) { Alert.alert('Plano Gratuito', 'Exclusão disponível apenas no plano Premium.', [{ text: 'Entendi' }, { text: 'Ver Premium', onPress: () => Linking.openURL('https://finanzaai.tech/premium') }]); return; } handleDelete(acc); }} style={[styles.btnDelete, isAccountLimitReached && { opacity: 0.4 }]} android_ripple={{ color: '#fee2e2' }}>
                                    <MaterialIcons name="delete-outline" size={16} color="#ef4444" />
                                    <Text style={styles.btnDeleteText}>{t('accounts.delete')}</Text>
                                </Pressable>
                            </View>
                        </View>
                    ))}
                </View>

                {/* Cartões */}
                <View className="px-6 mb-8">
                    <View className="flex-row items-center justify-between mb-4">
                        <Text className="text-sm font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest">{t('accounts.creditCards')}</Text>
                        <Pressable onPress={openCreateCc} hitSlop={10}>
                            <MaterialIcons name="add-circle" size={24} color="#9333ea" />
                        </Pressable>
                    </View>

                    {creditCards.length === 0 && !loading && (
                        <Pressable onPress={openCreateCc} style={[styles.emptyCard, { borderColor: '#f3e8ff' }]}>
                            <MaterialIcons name="credit-card" size={32} color="#d8b4fe" />
                            <Text style={[styles.emptyText, { color: '#c084fc' }]}>{t('accounts.noCards')}</Text>
                        </Pressable>
                    )}

                    {creditCards.map(cc => (
                        <View key={cc.id} className="bg-white dark:bg-slate-900 p-5 rounded-2xl mb-3 border border-slate-100 dark:border-slate-800 shadow-sm">
                            <View className="flex-row justify-between items-center">
                                <View className="flex-row items-center gap-4">
                                    <View className="w-12 h-12 rounded-xl bg-purple-50 border border-purple-100 items-center justify-center">
                                        <MaterialIcons name="credit-card" size={24} color="#9333ea" />
                                    </View>
                                    <View>
                                        <Text className="text-base font-bold text-slate-800 dark:text-white">{cc.name}</Text>
                                        <Text className="text-xs font-medium text-slate-400 dark:text-slate-500">{t('accounts.dueDay', { day: cc.dueDay })}</Text>
                                    </View>
                                </View>
                                <View className="items-end">
                                    <Text className="text-xs font-bold text-slate-400 dark:text-slate-500 uppercase">{t('accounts.limit')}</Text>
                                    <Text className="text-base font-black text-slate-800 dark:text-white">
                                        {formatCurrency(cc.limit)}
                                    </Text>
                                </View>
                            </View>

                            {/* Ações Cartão */}
                            <View style={styles.actionRow}>
                                <Pressable onPress={() => openEditCc(cc)} style={styles.btnEdit} android_ripple={{ color: '#e0e7ff' }}>
                                    <MaterialIcons name="edit" size={16} color="#4f46e5" />
                                    <Text style={styles.btnEditText}>{t('accounts.edit')}</Text>
                                </Pressable>
                                <Pressable onPress={() => handleDeleteCc(cc)} style={styles.btnDelete} android_ripple={{ color: '#fef2f2' }}>
                                    <MaterialIcons name="delete-outline" size={16} color="#ef4444" />
                                    <Text style={styles.btnDeleteText}>{t('accounts.delete')}</Text>
                                </Pressable>
                            </View>

                            {/* Nova compra no cartão */}
                            <Pressable
                                onPress={() => { setPurchaseCard({ card: cc, usedLimit: Number(invoiceData[cc.id]?.totalAmount) || 0 }); Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); }}
                                style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: 8, backgroundColor: '#9333ea', borderRadius: 10, paddingVertical: 8 }}
                            >
                                <MaterialIcons name="add-shopping-cart" size={16} color="white" />
                                <Text style={{ color: 'white', fontWeight: '700', fontSize: 12, textTransform: 'uppercase' }}>Nova Compra</Text>
                            </Pressable>

                            {/* Fatura atual + Parcelas */}
                            <View className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800">
                              <View className="flex-row items-center justify-between mb-2">
                                <Text className="text-xs font-black text-slate-400 dark:text-slate-500 uppercase">Fatura Atual</Text>
                                <View className="flex-row items-center gap-1">
                                  <Pressable onPress={() => fetchInvoice(cc.id)} hitSlop={8}>
                                    <MaterialIcons name="refresh" size={16} color="#0891b2" />
                                  </Pressable>
                                </View>
                              </View>
                              <CardInvoiceSection creditCardId={cc.id} accounts={accounts} refreshKey={invoiceRefreshKey} />
                            </View>

                            {/* Parcelas Ativas */}
                            {installments[cc.id] && installments[cc.id].length > 0 && (
                              <View className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800">
                                <Text className="text-xs font-black text-purple-500 uppercase mb-2">Parcelas</Text>
                                {installments[cc.id].filter(inst => inst.isActive).map(inst => (
                                  <View key={inst.id} className="bg-purple-50 rounded-xl p-3 mb-2 border border-purple-100">
                                    <View className="flex-row justify-between items-center">
                                      <View className="flex-1">
                                        <Text className="text-sm font-bold text-slate-800 dark:text-white" numberOfLines={1}>{inst.description}</Text>
                                        <Text className="text-xs text-purple-600 font-medium">
                                          {inst.currentInstallment}/{inst.installmentCount}x de {formatCurrency(inst.amountPerMonth)}
                                        </Text>
                                        {inst.entryAmount && Number(inst.entryAmount) > 0 && (
                                          <Text className="text-xs text-amber-600">Entrada: {formatCurrency(Number(inst.entryAmount))}</Text>
                                        )}
                                      </View>
                                      <View className="items-end">
                                        <Text className="text-sm font-black text-slate-800 dark:text-white">{formatCurrency(inst.totalAmount)}</Text>
                                        <Pressable
                                          onPress={() => {
                                            Alert.alert(
                                                'Excluir Parcelamento',
                                                `Deseja excluir "${inst.description}"? Todas as parcelas futuras serão removidas.`,
                                                [
                                                    { text: 'Cancelar', style: 'cancel' },
                                                    {
                                                        text: 'Excluir', style: 'destructive',
                                                        onPress: async () => {
                                                            try {
                                                                await creditCardService.deleteInstallment(inst.id);
                                                                fetchData();
                                                            } catch {
                                                                Alert.alert('Erro', 'Não foi possível excluir o parcelamento.');
                                                            }
                                                        }
                                                    }
                                                ]
                                            );
                                          }}
                                          hitSlop={8}
                                        >
                                          <MaterialIcons name="delete-outline" size={18} color="#ef4444" />
                                        </Pressable>
                                      </View>
                                    </View>
                                  </View>
                                ))}
                              </View>
                            )}
                        </View>
                    ))}
                </View>
                <View className="h-10" />
            </ScrollView>

            {/* ---- Modal CRIAR ---- */}
            <AccountFormModal
                visible={createModal}
                title="Nova Conta"
                name={name} setName={setName}
                type={type} setType={setType}
                balance={balance} setBalance={setBalance}
                saving={saving}
                onCancel={() => setCreateModal(false)}
                onSave={handleCreate}
                formatCurrencyInput={(v: string) => formatCurrencyInput(v, locale)}
            />

            {/* ---- Modal EDITAR ---- */}
            <AccountFormModal
                visible={editModal}
                title="Editar Conta"
                name={editName} setName={setEditName}
                type={editType} setType={setEditType}
                balance={editBalance} setBalance={setEditBalance} readOnlyBalance
                saving={saving}
                onCancel={() => setEditModal(false)}
                onSave={handleEdit}
                formatCurrencyInput={(v: string) => formatCurrencyInput(v, locale)}
            />

            {/* ---- Modal CARTÃO ---- */}
            <CreditCardFormModal
                visible={ccModal}
                title={editCc ? "Editar Cartão" : "Novo Cartão"}
                name={ccName} setName={setCcName}
                limit={ccLimit} setLimit={setCcLimit}
                closingDay={ccClosingDay} setClosingDay={setCcClosingDay}
                dueDay={ccDueDay} setDueDay={setCcDueDay}
                accountId={ccAccountId} setAccountId={setCcAccountId}
                accounts={accounts}
                saving={saving}
                onCancel={() => setCcModal(false)}
                onSave={handleSaveCc}
                formatCurrencyInput={(v: string) => formatCurrencyInput(v, locale)}
            />

            {purchaseCard && (
                <InstallmentPurchaseModal
                    key={purchaseCard.card.id}
                    card={purchaseCard.card}
                    purchaseCardUsed={purchaseCard.usedLimit}
                    accounts={accounts}
                    categories={categories}
                    onClose={() => setPurchaseCard(null)}
                    onSaved={() => {
                        setPurchaseCard(null);
                        setInvoiceRefreshKey(k => k + 1);
                        fetchData();
                        fetchInvoice(purchaseCard.card.id);
                    }}
                />
            )}
        </>
    );
}

const styles = StyleSheet.create({
    addButton: { backgroundColor: '#4f46e5', borderRadius: 14, width: 44, height: 44, alignItems: 'center', justifyContent: 'center', elevation: 4 },
    emptyCard: { borderWidth: 2, borderColor: '#e0e7ff', borderStyle: 'dashed', borderRadius: 16, alignItems: 'center', justifyContent: 'center', paddingVertical: 32, gap: 8 },
    emptyText: { color: '#a5b4fc', fontWeight: '600', fontSize: 14 },
    actionRow: { flexDirection: 'row', gap: 8, marginTop: 12, borderTopWidth: 1, borderTopColor: '#f1f5f9', paddingTop: 10 },
    btnEdit: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8, backgroundColor: '#eef2ff' },
    btnEditText: { color: '#4f46e5', fontWeight: '700', fontSize: 13 },
    btnDelete: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8, backgroundColor: '#fef2f2' },
    btnDeleteText: { color: '#ef4444', fontWeight: '700', fontSize: 13 },
});

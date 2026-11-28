import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useFocusEffect } from 'expo-router';
import api from '../../services/api';
import { useCurrency } from '../../context/CurrencyContext';
import { useOfflineActionGuard } from '../../hooks/useOfflineActionGuard';
import { invoiceService, type InvoiceDTO } from '../../services/invoiceService';
import type { Account } from '../../types';
import { formatCurrencyAmount, formatCurrencyInput, parseCurrencyToNumber } from '../../utils/currencyUtils';
import { ACCOUNT_TYPE_LABELS } from './accountOptions';

export function CardInvoiceSection({ creditCardId, accounts, refreshKey }: {
    creditCardId: string;
    accounts: Account[];
    refreshKey?: number;
}) {
    const [invoice, setInvoice] = useState<InvoiceDTO | null>(null);
    const [loading, setLoading] = useState(false);
    const [paying, setPaying] = useState(false);
    const [showPayModal, setShowPayModal] = useState(false);
    const [selectedAccountId, setSelectedAccountId] = useState('');
    const [isAccountPickerOpen, setIsAccountPickerOpen] = useState(false);
    const [payAmount, setPayAmount] = useState('');
    const { formatCurrency, locale } = useCurrency();
    const { ensureOnline } = useOfflineActionGuard();

    const loadInvoice = useCallback(async () => {
        setLoading(true);
        try {
            const res = await invoiceService.getCurrent(creditCardId);
            setInvoice(res.data);
            if (accounts.length > 0 && !selectedAccountId) {
                setSelectedAccountId(accounts[0].id);
            }
        } catch {
            setInvoice(null);
        } finally {
            setLoading(false);
        }
    }, [creditCardId, accounts]);

    useFocusEffect(useCallback(() => { loadInvoice(); }, [loadInvoice]));

    // Recarrega quando o pai mudar o refreshKey (ex: após criar compra)
    useEffect(() => { if (refreshKey) loadInvoice(); }, [refreshKey]);

    const handlePay = async () => {
        if (!invoice?.id || !selectedAccountId) return;
        if (!ensureOnline('pagar esta fatura')) return;
        const amount = payAmount ? parseCurrencyToNumber(payAmount) : undefined;
        if (amount !== undefined && (!Number.isFinite(amount) || amount <= 0)) {
            Alert.alert('Atenção', 'Informe um valor de pagamento maior que zero.');
            return;
        }
        setPaying(true);
        try {
            await invoiceService.payInvoice(invoice.id, { accountId: selectedAccountId, amount });
            Alert.alert('Sucesso', 'Fatura paga com sucesso!');
            setShowPayModal(false);
            setPayAmount('');
            await loadInvoice();
        } catch (err: any) {
            const msg = err?.response?.data?.message || 'Erro ao pagar fatura.';
            Alert.alert('Atenção', msg);
        } finally {
            setPaying(false);
        }
    };

    const remaining = invoice ? Number(invoice.totalAmount) - Number(invoice.paidAmount) : 0;
    const monthNames = ['', 'Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
    const selectedAccount = accounts.find(a => a.id === selectedAccountId);

    if (loading) {
        return <ActivityIndicator size="small" color="#0891b2" style={{ marginVertical: 8 }} />;
    }

    if (!invoice) {
        return (
            <Pressable onPress={loadInvoice} className="py-3 items-center">
                <Text className="text-xs text-slate-400 dark:text-slate-500">Sem faturas no momento</Text>
            </Pressable>
        );
    }

    return (
        <View>
                {/* Invoice summary card */}
            <View className="bg-indigo-50 dark:bg-indigo-950/40 rounded-2xl p-4 mb-2">
                <View className="flex-row justify-between items-center mb-2">
                    <Text className="text-sm font-bold text-indigo-700">
                        {monthNames[invoice.referenceMonth]}/{invoice.referenceYear}
                    </Text>
                    <Text className="text-sm text-slate-500 dark:text-slate-400">
                        Fecha: {new Date(invoice.closingDate).toLocaleDateString('pt-BR')}
                    </Text>
                </View>
                <View className="flex-row justify-between items-center mb-2">
                    <Text className="text-xl font-black text-slate-800 dark:text-white">
                        {formatCurrency(Number(invoice.totalAmount))}
                    </Text>
                    {remaining > 0 && (
                        <Text className="text-sm text-rose-600 font-semibold">
                            Falta: {formatCurrency(remaining)}
                        </Text>
                    )}
                </View>
                {invoice.isPaid && (
                    <View className="flex-row items-center gap-1 mb-2">
                        <MaterialIcons name="check-circle" size={16} color="#10b981" />
                        <Text className="text-sm text-emerald-600 font-bold">Fatura paga</Text>
                    </View>
                )}
                {!invoice.isPaid && remaining > 0 && (
                    <Pressable
                        onPress={() => {
                            setPayAmount(formatCurrencyAmount(remaining, locale));
                            if (accounts.length > 0) setSelectedAccountId(accounts[0].id);
                            setShowPayModal(true);
                        }}
                        className="mb-2 bg-cyan-600 rounded-xl py-3 items-center"
                    >
                        <Text className="text-white font-bold text-sm uppercase">Pagar Fatura</Text>
                    </Pressable>
                )}
                {invoice.transactions && invoice.transactions.length > 0 && (
                    <View className="mt-1 border-t border-indigo-100 pt-2">
                        <Text className="text-sm font-bold text-slate-500 dark:text-slate-400 mb-2">
                            {invoice.transactions.length} compra{invoice.transactions.length > 1 ? 's' : ''}
                        </Text>
                        {invoice.transactions.map(t => (
                            <View key={t.id} className="flex-row justify-between items-center py-2 border-b border-indigo-100 last:border-b-0">
                                <Text className="text-sm text-slate-700 dark:text-slate-100 font-medium" numberOfLines={1} style={{ flex: 1 }}>
                                    {t.description}
                                </Text>
                                <View className="flex-row items-center gap-3 ml-2">
                                    <Text className="text-sm font-bold text-rose-600">
                                        {formatCurrency(Number(t.amount))}
                                    </Text>
                                    <Pressable
                                        onPress={() => {
                                            Alert.alert(
                                                'Excluir Lançamento',
                                                `Deseja excluir "${t.description}"?`,
                                                [
                                                    { text: 'Cancelar', style: 'cancel' },
                                                    {
                                                        text: 'Excluir', style: 'destructive',
                                                        onPress: async () => {
                                                            if (!ensureOnline('excluir este lançamento')) return;
                                                            try {
                                                                await api.delete(`/transactions/${t.id}`);
                                                                await loadInvoice();
                                                            } catch {
                                                                Alert.alert('Erro', 'Não foi possível excluir.');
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
                        ))}
                    </View>
                )}
            </View>

            {/* Pay Invoice Modal */}
            <Modal visible={showPayModal} animationType="slide" transparent onRequestClose={() => setShowPayModal(false)}>
                <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.4)' }}>
                    <View style={{ backgroundColor: 'white', borderTopLeftRadius: 32, borderTopRightRadius: 32, maxHeight: '90%' }}>
                        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: 24, paddingBottom: 40 }}>
                            <View style={{ width: 40, height: 4, backgroundColor: '#e2e8f0', borderRadius: 99, alignSelf: 'center', marginBottom: 20 }} />
                            <Text style={{ fontSize: 20, fontWeight: '900', color: '#1e293b', marginBottom: 16 }}>Pagar Fatura</Text>

                            {/* Conta para Débito */}
                            <Text style={{ fontSize: 12, fontWeight: '700', color: '#64748b', textTransform: 'uppercase', marginBottom: 6 }}>Conta para Débito</Text>
                            <Pressable
                                onPress={() => { setIsAccountPickerOpen(true); Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); }}
                                style={{ backgroundColor: '#f8fafc', borderRadius: 12, borderWidth: 1, borderColor: '#e2e8f0', padding: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}
                            >
                                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                                    <MaterialIcons name="account-balance" size={18} color={selectedAccountId ? '#4f46e5' : '#94a3b8'} />
                                    <Text style={{ fontSize: 15, fontWeight: '600', color: selectedAccountId ? '#1e293b' : '#94a3b8' }}>
                                        {selectedAccount ? selectedAccount.name : 'Selecione uma conta'}
                                    </Text>
                                </View>
                                <MaterialIcons name="expand-more" size={24} color="#64748b" />
                            </Pressable>

                            {/* Valor */}
                            <Text style={{ fontSize: 12, fontWeight: '700', color: '#64748b', textTransform: 'uppercase', marginBottom: 6 }}>Valor (deixe vazio para pagar total)</Text>
                            <TextInput
                                style={{ backgroundColor: '#f8fafc', borderWidth: 1.5, borderColor: '#e2e8f0', borderRadius: 12, paddingHorizontal: 16, paddingVertical: 12, fontSize: 16, fontWeight: '600', color: '#1e293b', marginBottom: 16 }}
                                placeholder={formatCurrency(remaining)}
                                placeholderTextColor="#94a3b8"
                                keyboardType="numeric"
                                value={payAmount}
                                onChangeText={(text) => setPayAmount(formatCurrencyInput(text, locale))}
                            />

                            <View style={{ flexDirection: 'row', gap: 12 }}>
                                <Pressable onPress={() => setShowPayModal(false)} style={{ flex: 1, paddingVertical: 14, borderRadius: 14, backgroundColor: '#f1f5f9', alignItems: 'center' }}>
                                    <Text style={{ fontWeight: '700', color: '#64748b', textTransform: 'uppercase', fontSize: 13 }}>Cancelar</Text>
                                </Pressable>
                                <Pressable onPress={handlePay} style={{ flex: 2, paddingVertical: 14, borderRadius: 14, backgroundColor: '#0891b2', alignItems: 'center' }} disabled={paying}>
                                    {paying ? <ActivityIndicator color="white" /> : <Text style={{ fontWeight: '800', color: 'white', textTransform: 'uppercase', fontSize: 13 }}>Confirmar Pagamento</Text>}
                                </Pressable>
                            </View>
                        </ScrollView>
                    </View>
                </KeyboardAvoidingView>

                {/* Account picker modal */}
                <Modal visible={isAccountPickerOpen} transparent animationType="fade" onRequestClose={() => setIsAccountPickerOpen(false)}>
                    <View style={{ flex: 1, backgroundColor: 'rgba(15, 23, 42, 0.4)', justifyContent: 'center', padding: 24 }}>
                        <View style={{ backgroundColor: 'white', borderRadius: 32, padding: 16, maxHeight: '70%' }}>
                            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, paddingHorizontal: 8 }}>
                                <Text style={{ fontSize: 18, fontWeight: '900', color: '#1e293b' }}>Escolher Conta</Text>
                                <Pressable onPress={() => setIsAccountPickerOpen(false)} style={{ padding: 4 }}>
                                    <MaterialIcons name="close" size={24} color="#94a3b8" />
                                </Pressable>
                            </View>
                            <ScrollView showsVerticalScrollIndicator={false}>
                                {accounts.map(acc => (
                                    <Pressable
                                        key={acc.id}
                                        onPress={() => { setSelectedAccountId(acc.id); setIsAccountPickerOpen(false); Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); }}
                                        style={{ flexDirection: 'row', alignItems: 'center', padding: 16, backgroundColor: selectedAccountId === acc.id ? '#f1f5f9' : 'transparent', borderRadius: 16, borderWidth: 1, borderColor: selectedAccountId === acc.id ? '#e2e8f0' : 'transparent', marginBottom: 8 }}
                                    >
                                        <MaterialIcons name="account-balance" size={22} color={selectedAccountId === acc.id ? '#4f46e5' : '#94a3b8'} style={{ marginRight: 14 }} />
                                        <Text style={{ fontSize: 16, fontWeight: '700', color: selectedAccountId === acc.id ? '#4f46e5' : '#475569', flex: 1 }}>{acc.name}</Text>
                                        <Text style={{ fontSize: 12, fontWeight: '600', color: selectedAccountId === acc.id ? '#4f46e5' : '#94a3b8', marginRight: 8 }}>{ACCOUNT_TYPE_LABELS[acc.type] ?? acc.type}</Text>
                                        {selectedAccountId === acc.id && <MaterialIcons name="check" size={20} color="#4f46e5" />}
                                    </Pressable>
                                ))}
                            </ScrollView>
                        </View>
                    </View>
                </Modal>
            </Modal>
        </View>
    );
}

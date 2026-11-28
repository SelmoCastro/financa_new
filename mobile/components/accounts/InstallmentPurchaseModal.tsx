import React, { useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useCurrency } from '../../context/CurrencyContext';
import { creditCardService } from '../../services/creditCardService';
import type { Account, CreditCard } from '../../types';
import { getCategoryEmoji } from '../../utils/categoryIcons';
import { formatCurrencyAmount, formatCurrencyInput, parseCurrencyToNumber } from '../../utils/currencyUtils';
import { accountFormStyles as styles } from './accountFormStyles';
import { ACCOUNT_TYPE_LABELS } from './accountOptions';

export interface PurchaseCategory {
    id: string;
    name: string;
    type: string;
    icon?: string;
    color?: string;
}

interface InstallmentPurchaseModalProps {
    card: CreditCard;
    purchaseCardUsed: number;
    accounts: Account[];
    categories: PurchaseCategory[];
    onClose: () => void;
    onSaved: () => void;
}

export function InstallmentPurchaseModal({
    card, purchaseCardUsed, accounts, categories, onClose, onSaved,
}: InstallmentPurchaseModalProps) {
    const { formatCurrency, locale } = useCurrency();
    const purchaseCardLimit = Number(card.limit) || 0;
    const [purchaseDesc, setPurchaseDesc] = useState('');
    const [purchaseTotal, setPurchaseTotal] = useState('');
    const [purchaseInstallments, setPurchaseInstallments] = useState('1');
    const [purchaseEntry, setPurchaseEntry] = useState('');
    const purchaseDueDay = String(card.dueDay || 10);
    const [purchaseAccountId, setPurchaseAccountId] = useState('');
    const [purchaseCategoryId, setPurchaseCategoryId] = useState('');
    const [isCategoryPickerOpen, setIsCategoryPickerOpen] = useState(false);
    const [isPurchaseAccountPickerOpen, setIsPurchaseAccountPickerOpen] = useState(false);
    const [savingPurchase, setSavingPurchase] = useState(false);
    // Custom installment values
    const [useCustomValues, setUseCustomValues] = useState(false);
    const [installmentAmounts, setInstallmentAmounts] = useState<string[]>([]);

    const handleSave = async () => {
        if (!purchaseDesc.trim() || !purchaseTotal) {
            Alert.alert('Atenção', 'Preencha descrição e valor.');
            return;
        }
        const totalAmount = parseCurrencyToNumber(purchaseTotal);
        if (totalAmount <= 0) {
            Alert.alert('Atenção', 'O valor deve ser maior que zero.');
            return;
        }
        if (purchaseCardLimit > 0 && purchaseCardUsed + totalAmount > purchaseCardLimit) {
            Alert.alert('Atenção', `O valor ultrapassa o limite disponível. Disponível: R$ ${(purchaseCardLimit - purchaseCardUsed).toFixed(2)}`);
            return;
        }

        const installmentCount = parseInt(purchaseInstallments) || 1;
        const entryAmount = purchaseEntry ? parseCurrencyToNumber(purchaseEntry) : undefined;
        const installmentValues = useCustomValues && installmentCount > 1
            ? installmentAmounts.map(value => ({ amount: parseCurrencyToNumber(value) }))
            : undefined;

        if (installmentValues) {
            const sum = installmentValues.reduce((total, item) => total + item.amount, 0);
            if (Math.abs(sum - totalAmount) > 0.02) {
                Alert.alert('Atenção', `A soma das parcelas (R$ ${sum.toFixed(2)}) não confere com o valor total (R$ ${totalAmount.toFixed(2)}).`);
                return;
            }
        }

        setSavingPurchase(true);
        try {
            await creditCardService.createInstallment(card.id, {
                description: purchaseDesc.trim(),
                totalAmount,
                installmentCount,
                ...(entryAmount && !useCustomValues ? { entryAmount } : {}),
                dueDay: parseInt(purchaseDueDay) || 10,
                ...(purchaseAccountId ? { accountId: purchaseAccountId } : {}),
                ...(purchaseCategoryId ? { categoryId: purchaseCategoryId } : {}),
                ...(installmentValues ? { installmentValues } : {}),
            });
            onSaved();
        } catch (err: any) {
            const msg = err?.response?.data?.message || 'Falha ao lançar compra.';
            Alert.alert('Erro', msg);
        } finally {
            setSavingPurchase(false);
        }
    };

    return (
        <Modal visible animationType="slide" transparent onRequestClose={onClose}>
            <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.4)' }}>
                <View style={{ backgroundColor: 'white', borderTopLeftRadius: 32, borderTopRightRadius: 32, maxHeight: '90%' }}>
                    <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: 24, paddingBottom: 40 }}>
                        <View style={{ width: 40, height: 4, backgroundColor: '#e2e8f0', borderRadius: 99, alignSelf: 'center', marginBottom: 20 }} />
                        <Text style={{ fontSize: 20, fontWeight: '900', color: '#1e293b', marginBottom: 20 }}>Nova Compra Parcelada</Text>

                        {/* Descrição */}
                        <Text style={styles.label}>Descrição</Text>
                        <TextInput
                            style={styles.input}
                            placeholder="Ex: Notebook, Geladeira..."
                            placeholderTextColor="#94a3b8"
                            value={purchaseDesc}
                            onChangeText={setPurchaseDesc}
                        />

                        {/* Valor total */}
                        <Text style={styles.label}>Valor Total (R$)</Text>
                        <TextInput
                            style={styles.input}
                            placeholder="0,00"
                            placeholderTextColor="#94a3b8"
                            keyboardType="numeric"
                            value={purchaseTotal}
                            onChangeText={(v) => setPurchaseTotal(formatCurrencyInput(v, locale))}
                        />
                        {purchaseCardLimit > 0 && (() => {
                            const currentTotal = purchaseTotal ? parseCurrencyToNumber(purchaseTotal) : 0;
                            const availableLimit = purchaseCardLimit - purchaseCardUsed;
                            const overLimit = (purchaseCardUsed + currentTotal) > purchaseCardLimit;
                            return (
                                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: -10, marginBottom: 8 }}>
                                    <Text style={{ fontSize: 11, color: overLimit ? '#ef4444' : '#94a3b8', fontWeight: '600' }}>
                                        Disponível: {formatCurrency(availableLimit - currentTotal)} / {formatCurrency(purchaseCardLimit)}
                                    </Text>
                                    {overLimit && <Text style={{ fontSize: 11, color: '#ef4444', fontWeight: '700' }}>Excede o limite!</Text>}
                                </View>
                            );
                        })()}

                        {/* Parcelas */}
                        <View style={{ flexDirection: 'row', gap: 12 }}>
                            <View style={{ flex: 1 }}>
                                <Text style={styles.label}>N° Parcelas</Text>
                                <TextInput
                                    style={styles.input}
                                    placeholder="1"
                                    placeholderTextColor="#94a3b8"
                                    keyboardType="numeric"
                                    value={purchaseInstallments}
                                    onChangeText={setPurchaseInstallments}
                                />
                            </View>
                            <View style={{ flex: 1 }}>
                                <Text style={styles.label}>Dia Venc.</Text>
                                <View style={[styles.input, { justifyContent: 'center', backgroundColor: '#f1f5f9' }]}>
                                    <Text style={{ fontSize: 15, fontWeight: '600', color: '#64748b' }}>
                                        Dia {purchaseDueDay} <Text style={{ fontSize: 11, color: '#94a3b8' }}>(do cartão)</Text>
                                    </Text>
                                </View>
                            </View>
                        </View>

                        {/* Entrada */}
                        <Text style={styles.label}>Entrada (opcional)</Text>
                        <Text style={{ fontSize: 11, color: '#94a3b8', marginTop: -10, marginBottom: 4 }}>Deixe 0 se não houver entrada</Text>
                        <TextInput
                            style={styles.input}
                            placeholder="0,00"
                            placeholderTextColor="#94a3b8"
                            keyboardType="numeric"
                            value={purchaseEntry}
                            onChangeText={(v) => setPurchaseEntry(formatCurrencyInput(v, locale))}
                        />

                        {/* Valores por parcela */}
                        {parseInt(purchaseInstallments) > 1 && (
                            <View style={{ marginTop: 8 }}>
                                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                                    <Text style={[styles.label, { marginBottom: 0 }]}>Valor por parcela</Text>
                                    <Pressable
                                        onPress={() => {
                                            const newVal = !useCustomValues;
                                            setUseCustomValues(newVal);
                                            if (!newVal) {
                                                setInstallmentAmounts([]);
                                            } else {
                                                const count = parseInt(purchaseInstallments) || 1;
                                                const totalNum = purchaseTotal ? parseCurrencyToNumber(purchaseTotal) : 0;
                                                const equalShare = count > 0 ? totalNum / count : 0;
                                                setInstallmentAmounts(
                                                    Array.from({ length: count }, () => formatCurrencyAmount(equalShare, locale))
                                                );
                                            }
                                        }}
                                        style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}
                                    >
                                        <View style={{
                                            width: 18, height: 18, borderRadius: 4, borderWidth: 2,
                                            borderColor: useCustomValues ? '#4f46e5' : '#cbd5e1',
                                            backgroundColor: useCustomValues ? '#4f46e5' : 'white',
                                            alignItems: 'center', justifyContent: 'center'
                                        }}>
                                            {useCustomValues && <MaterialIcons name="check" size={12} color="white" />}
                                        </View>
                                        <Text style={{ fontSize: 12, color: '#64748b', fontWeight: '600' }}>Personalizar</Text>
                                    </Pressable>
                                </View>
                                {useCustomValues && (() => {
                                    const count = parseInt(purchaseInstallments) || 1;
                                    const totalNum = purchaseTotal ? parseCurrencyToNumber(purchaseTotal) : 0;
                                    const sumValues = installmentAmounts.reduce((acc, v) => acc + (v ? parseCurrencyToNumber(v) : 0), 0);
                                    const diff = Math.abs(sumValues - totalNum);
                                    return (
                                        <View>
                                            {Array.from({ length: count }, (_, i) => (
                                                <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                                                    <Text style={{ fontSize: 13, color: '#64748b', fontWeight: '600', width: 50 }}>
                                                        {i + 1}ª parcela
                                                    </Text>
                                                    <TextInput
                                                        style={[styles.input, { flex: 1, marginBottom: 0 }]}
                                                        placeholder="0,00"
                                                        placeholderTextColor="#94a3b8"
                                                        keyboardType="numeric"
                                                        value={installmentAmounts[i] || ''}
                                                        onChangeText={(v) => {
                                                            const newAmounts = [...installmentAmounts];
                                                            newAmounts[i] = formatCurrencyInput(v, locale);
                                                            setInstallmentAmounts(newAmounts);
                                                        }}
                                                    />
                                                </View>
                                            ))}
                                            {count > 0 && (
                                                <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 4 }}>
                                                    <Text style={{ fontSize: 12, color: diff > 0.02 ? '#ef4444' : '#22c55e', fontWeight: '600' }}>
                                                        Soma: {formatCurrency(sumValues)}
                                                    </Text>
                                                    <Text style={{ fontSize: 12, color: diff > 0.02 ? '#ef4444' : '#22c55e', fontWeight: '600' }}>
                                                        {diff > 0.02 ? `Falta ${formatCurrency(totalNum - sumValues)}` : '✓ Valores conferem'}
                                                    </Text>
                                                </View>
                                            )}
                                        </View>
                                    );
                                })()}
                            </View>
                        )}

                        {/* Categoria */}
                        <Text style={styles.label}>Categoria (opcional)</Text>
                        <Pressable
                            onPress={() => { setIsCategoryPickerOpen(true); Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); }}
                            style={{ backgroundColor: '#f8fafc', borderRadius: 12, borderWidth: 1.5, borderColor: purchaseCategoryId ? '#4f46e5' : '#e2e8f0', paddingHorizontal: 16, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}
                        >
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                                <MaterialIcons name="category" size={18} color={purchaseCategoryId ? '#4f46e5' : '#94a3b8'} />
                                <Text style={{ fontSize: 15, fontWeight: '600', color: purchaseCategoryId ? '#1e293b' : '#94a3b8' }}>
                                    {purchaseCategoryId ? (categories.find((c) => c.id === purchaseCategoryId)?.name || 'Categoria') : 'Sem categoria'}
                                </Text>
                            </View>
                            <MaterialIcons name="expand-more" size={20} color="#64748b" />
                        </Pressable>

                        {/* Conta para Débito */}
                        <Text style={styles.label}>Conta para Débito (opcional)</Text>
                        <Pressable
                            onPress={() => { setIsPurchaseAccountPickerOpen(true); Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); }}
                            style={{ backgroundColor: '#f8fafc', borderRadius: 12, borderWidth: 1.5, borderColor: purchaseAccountId ? '#4f46e5' : '#e2e8f0', paddingHorizontal: 16, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}
                        >
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                                <MaterialIcons name="account-balance" size={18} color={purchaseAccountId ? '#4f46e5' : '#94a3b8'} />
                                <Text style={{ fontSize: 15, fontWeight: '600', color: purchaseAccountId ? '#1e293b' : '#94a3b8' }}>
                                    {purchaseAccountId ? (accounts.find(a => a.id === purchaseAccountId)?.name || 'Conta') : 'Nenhuma'}
                                </Text>
                            </View>
                            <MaterialIcons name="expand-more" size={20} color="#64748b" />
                        </Pressable>

                        {/* Prévia */}
                        {purchaseTotal && Number(purchaseInstallments) > 0 && (() => {
                            const total = parseCurrencyToNumber(purchaseTotal) || 0;
                            const installments = Math.max(1, parseInt(purchaseInstallments) || 1);
                            const entry = purchaseEntry ? parseCurrencyToNumber(purchaseEntry) : 0;
                            const remaining = Math.max(0, total - entry);
                            const perMonth = installments > 1 ? remaining / (installments - (entry > 0 ? 1 : 0)) : remaining;
                            return (
                                <View style={{ backgroundColor: '#f0fdfa', borderRadius: 16, padding: 14, borderWidth: 1, borderColor: '#99f6e4', marginBottom: 16 }}>
                                    <Text style={{ fontSize: 10, fontWeight: '900', color: '#0891b2', textTransform: 'uppercase', letterSpacing: 1, marginBottom: 8 }}>Prévia</Text>
                                    {entry > 0 && (
                                        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                                            <Text style={{ fontSize: 13, fontWeight: '600', color: '#d97706' }}>Entrada</Text>
                                            <Text style={{ fontSize: 13, fontWeight: '800', color: '#d97706' }}>{formatCurrency(entry)}</Text>
                                        </View>
                                    )}
                                    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                                        <Text style={{ fontSize: 13, fontWeight: '600', color: '#475569' }}>
                                            {installments > 1 ? `${entry > 0 ? installments - 1 : installments}x de` : '1x de'}
                                        </Text>
                                        <Text style={{ fontSize: 13, fontWeight: '800', color: '#0891b2' }}>{formatCurrency(perMonth)}</Text>
                                    </View>
                                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 6, paddingTop: 6, borderTopWidth: 1, borderTopColor: '#ccfbf1' }}>
                                        <Text style={{ fontSize: 13, fontWeight: '700', color: '#334155' }}>Total</Text>
                                        <Text style={{ fontSize: 13, fontWeight: '900', color: '#1e293b' }}>{formatCurrency(total)}</Text>
                                    </View>
                                </View>
                            );
                        })()}

                        <View style={styles.row}>
                            <Pressable onPress={onClose} style={styles.btnCancel}>
                                <Text style={styles.btnCancelText}>Cancelar</Text>
                            </Pressable>
                            <Pressable
                                onPress={handleSave}
                                style={[styles.btnSave, { backgroundColor: '#9333ea' }]}
                                disabled={savingPurchase}
                            >
                                {savingPurchase ? <ActivityIndicator color="white" size="small" /> : <Text style={styles.btnSaveText}>Adicionar</Text>}
                            </Pressable>
                        </View>
                    </ScrollView>
                </View>
            </KeyboardAvoidingView>

            {/* Category Picker Modal */}
            <Modal visible={isCategoryPickerOpen} transparent animationType="fade" onRequestClose={() => setIsCategoryPickerOpen(false)}>
                <View style={{ flex: 1, backgroundColor: 'rgba(15, 23, 42, 0.4)', justifyContent: 'center', padding: 24 }}>
                    <View style={{ backgroundColor: 'white', borderRadius: 32, padding: 16, maxHeight: '80%' }}>
                        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, paddingHorizontal: 8 }}>
                            <Text style={{ fontSize: 18, fontWeight: '900', color: '#1e293b' }}>Categoria</Text>
                            <Pressable onPress={() => setIsCategoryPickerOpen(false)} style={{ padding: 4 }}>
                                <MaterialIcons name="close" size={24} color="#94a3b8" />
                            </Pressable>
                        </View>
                        <ScrollView showsVerticalScrollIndicator={false}>
                            <Pressable
                                onPress={() => { setPurchaseCategoryId(''); setIsCategoryPickerOpen(false); Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); }}
                                style={{ flexDirection: 'row', alignItems: 'center', padding: 16, backgroundColor: !purchaseCategoryId ? '#f1f5f9' : 'transparent', borderRadius: 16, borderWidth: 1, borderColor: !purchaseCategoryId ? '#e2e8f0' : 'transparent', marginBottom: 8 }}
                            >
                                <MaterialIcons name="block" size={22} color={!purchaseCategoryId ? '#4f46e5' : '#94a3b8'} style={{ marginRight: 14 }} />
                                <Text style={{ fontSize: 16, fontWeight: '700', color: !purchaseCategoryId ? '#4f46e5' : '#475569', flex: 1 }}>Sem categoria</Text>
                                {!purchaseCategoryId && <MaterialIcons name="check" size={20} color="#4f46e5" />}
                            </Pressable>
                            {categories.filter((c) => c.type === 'EXPENSE').map((c) => (
                                <Pressable
                                    key={c.id}
                                    onPress={() => { setPurchaseCategoryId(c.id); setIsCategoryPickerOpen(false); Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); }}
                                    style={{ flexDirection: 'row', alignItems: 'center', padding: 16, backgroundColor: purchaseCategoryId === c.id ? '#f1f5f9' : 'transparent', borderRadius: 16, borderWidth: 1, borderColor: purchaseCategoryId === c.id ? '#e2e8f0' : 'transparent', marginBottom: 8 }}
                                >
                                    <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: c.color || '#e2e8f0', alignItems: 'center', justifyContent: 'center', marginRight: 12 }}>
                                        <Text style={{ fontSize: 14 }}>{getCategoryEmoji(c.icon)}</Text>
                                    </View>
                                    <Text style={{ fontSize: 16, fontWeight: '700', color: purchaseCategoryId === c.id ? '#4f46e5' : '#475569', flex: 1 }}>{c.name}</Text>
                                    {purchaseCategoryId === c.id && <MaterialIcons name="check" size={20} color="#4f46e5" />}
                                </Pressable>
                            ))}
                        </ScrollView>
                    </View>
                </View>
            </Modal>

            {/* Purchase Account Picker Modal */}
            <Modal visible={isPurchaseAccountPickerOpen} transparent animationType="fade" onRequestClose={() => setIsPurchaseAccountPickerOpen(false)}>
                <View style={{ flex: 1, backgroundColor: 'rgba(15, 23, 42, 0.4)', justifyContent: 'center', padding: 24 }}>
                    <View style={{ backgroundColor: 'white', borderRadius: 32, padding: 16, maxHeight: '70%' }}>
                        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, paddingHorizontal: 8 }}>
                            <Text style={{ fontSize: 18, fontWeight: '900', color: '#1e293b' }}>Conta para Débito</Text>
                            <Pressable onPress={() => setIsPurchaseAccountPickerOpen(false)} style={{ padding: 4 }}>
                                <MaterialIcons name="close" size={24} color="#94a3b8" />
                            </Pressable>
                        </View>
                        <ScrollView showsVerticalScrollIndicator={false}>
                            <Pressable
                                onPress={() => { setPurchaseAccountId(''); setIsPurchaseAccountPickerOpen(false); Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); }}
                                style={{ flexDirection: 'row', alignItems: 'center', padding: 16, backgroundColor: !purchaseAccountId ? '#f1f5f9' : 'transparent', borderRadius: 16, borderWidth: 1, borderColor: !purchaseAccountId ? '#e2e8f0' : 'transparent', marginBottom: 8 }}
                            >
                                <MaterialIcons name="block" size={22} color={!purchaseAccountId ? '#4f46e5' : '#94a3b8'} style={{ marginRight: 14 }} />
                                <Text style={{ fontSize: 16, fontWeight: '700', color: !purchaseAccountId ? '#4f46e5' : '#475569', flex: 1 }}>Nenhuma</Text>
                                {!purchaseAccountId && <MaterialIcons name="check" size={20} color="#4f46e5" />}
                            </Pressable>
                            {accounts.map(acc => (
                                <Pressable
                                    key={acc.id}
                                    onPress={() => { setPurchaseAccountId(acc.id); setIsPurchaseAccountPickerOpen(false); Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); }}
                                    style={{ flexDirection: 'row', alignItems: 'center', padding: 16, backgroundColor: purchaseAccountId === acc.id ? '#f1f5f9' : 'transparent', borderRadius: 16, borderWidth: 1, borderColor: purchaseAccountId === acc.id ? '#e2e8f0' : 'transparent', marginBottom: 8 }}
                                >
                                    <MaterialIcons name="account-balance" size={22} color={purchaseAccountId === acc.id ? '#4f46e5' : '#94a3b8'} style={{ marginRight: 14 }} />
                                    <Text style={{ fontSize: 16, fontWeight: '700', color: purchaseAccountId === acc.id ? '#4f46e5' : '#475569', flex: 1 }}>{acc.name}</Text>
                                    <Text style={{ fontSize: 12, fontWeight: '600', color: purchaseAccountId === acc.id ? '#4f46e5' : '#94a3b8', marginRight: 8 }}>{ACCOUNT_TYPE_LABELS[acc.type] ?? acc.type}</Text>
                                    {purchaseAccountId === acc.id && <MaterialIcons name="check" size={20} color="#4f46e5" />}
                                </Pressable>
                            ))}
                        </ScrollView>
                    </View>
                </View>
            </Modal>
        </Modal>
    );
}

import React, { useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import type { Account } from '../../types';
import { accountFormStyles as styles } from './accountFormStyles';
import { ACCOUNT_TYPES, ACCOUNT_TYPE_LABELS, BANKS } from './accountOptions';

export function AccountFormModal({ visible, title, name, setName, type, setType, balance, setBalance, readOnlyBalance = false, saving, onCancel, onSave, formatCurrencyInput }: {
    visible: boolean; title: string;
    name: string; setName: (v: string) => void;
    type: string; setType: (v: string) => void;
    balance: string; setBalance: (v: string) => void;
    readOnlyBalance?: boolean;
    saving: boolean; onCancel: () => void; onSave: () => void;
    formatCurrencyInput: (v: string) => string;
}) {

    return (
        <Modal visible={visible} animationType="slide" transparent onRequestClose={onCancel}>
            <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.modalOverlay}>
                <View style={styles.sheet}>
                    <View style={styles.handle} />
                    <Text style={styles.sheetTitle}>{title}</Text>

                    <Text style={styles.label}>Instituição ou Local</Text>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 16 }}>
                        <View style={{ flexDirection: 'row', gap: 8 }}>
                            {BANKS.map(b => (
                                <Pressable key={b} onPress={() => setName(b)} style={[styles.typeChip, name === b && styles.typeChipActive]}>
                                    <Text style={[styles.typeChipText, name === b && styles.typeChipTextActive]}>{b}</Text>
                                </Pressable>
                            ))}
                        </View>
                    </ScrollView>

                    <Text style={styles.label}>Tipo</Text>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 16 }}>
                        <View style={{ flexDirection: 'row', gap: 8 }}>
                            {ACCOUNT_TYPES.map(t => (
                                <Pressable key={t} onPress={() => setType(t)} style={[styles.typeChip, type === t && styles.typeChipActive]}>
                                    <Text style={[styles.typeChipText, type === t && styles.typeChipTextActive]}>{ACCOUNT_TYPE_LABELS[t]}</Text>
                                </Pressable>
                            ))}
                        </View>
                    </ScrollView>

                    <Text style={styles.label}>Saldo</Text>
                    <TextInput
                        style={styles.input} placeholder="0,00" placeholderTextColor="#94a3b8"
                        keyboardType="numeric" value={balance} editable={!readOnlyBalance}
                        onChangeText={(v) => setBalance(formatCurrencyInput(v))}
                    />

                    <View style={styles.row}>
                        <Pressable onPress={onCancel} style={styles.btnCancel}>
                            <Text style={styles.btnCancelText}>Cancelar</Text>
                        </Pressable>
                        <Pressable onPress={onSave} style={styles.btnSave} disabled={saving}>
                            {saving ? <ActivityIndicator color="white" size="small" /> : <Text style={styles.btnSaveText}>Salvar</Text>}
                        </Pressable>
                    </View>
                </View>
            </KeyboardAvoidingView>
        </Modal>
    );
}

// ---------- Sub-componente do modal de Cartão ----------
export function CreditCardFormModal({
    visible, title, accounts,
    name, setName,
    limit, setLimit,
    closingDay, setClosingDay,
    dueDay, setDueDay,
    accountId, setAccountId,
    saving, onCancel, onSave,
    formatCurrencyInput,
}: {
    visible: boolean; title: string; accounts: Account[];
    name: string; setName: (v: string) => void;
    limit: string; setLimit: (v: string) => void;
    closingDay: string; setClosingDay: (v: string) => void;
    dueDay: string; setDueDay: (v: string) => void;
    accountId: string; setAccountId: (v: string) => void;
    saving: boolean; onCancel: () => void; onSave: () => void;
    formatCurrencyInput: (v: string) => string;
}) {
    const [isDebitAccountOpen, setIsDebitAccountOpen] = useState(false);
    const selectedDebitAccount = accounts.find(a => a.id === accountId);
    return (
        <Modal visible={visible} animationType="slide" transparent onRequestClose={onCancel}>
            <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.modalOverlay}>
                <View style={styles.sheet}>
                    <View style={styles.handle} />
                    <Text style={styles.sheetTitle}>{title}</Text>

                    <Text style={styles.label}>Nome do Cartão</Text>
                    <TextInput style={styles.input} placeholder="Ex: Nubank, Itaú..." placeholderTextColor="#94a3b8" value={name} onChangeText={setName} />

                    <View style={{ flexDirection: 'row', gap: 12 }}>
                        <View style={{ flex: 1 }}>
                            <Text style={styles.label}>Limite Mensal</Text>
                            <TextInput
                                style={styles.input} placeholder="0,00" placeholderTextColor="#94a3b8"
                                keyboardType="numeric" value={limit}
                                onChangeText={(v) => setLimit(formatCurrencyInput(v))}
                            />
                        </View>
                    </View>

                    <View style={{ flexDirection: 'row', gap: 12 }}>
                        <View style={{ flex: 1 }}>
                            <Text style={styles.label}>Corte</Text>
                            <TextInput
                                style={styles.input} placeholder="Dia" placeholderTextColor="#94a3b8"
                                keyboardType="numeric" value={closingDay} onChangeText={setClosingDay}
                            />
                        </View>
                        <View style={{ flex: 1 }}>
                            <Text style={styles.label}>Venc.</Text>
                            <TextInput
                                style={styles.input} placeholder="Dia" placeholderTextColor="#94a3b8"
                                keyboardType="numeric" value={dueDay} onChangeText={setDueDay}
                            />
                        </View>
                    </View>

                    <Text style={styles.label}>Conta para Débito (Opcional)</Text>
                    <Pressable
                        onPress={() => { setIsDebitAccountOpen(true); Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); }}
                        style={{ backgroundColor: '#f8fafc', borderRadius: 12, borderWidth: 1, borderColor: accountId ? '#4f46e5' : '#e2e8f0', padding: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}
                    >
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                            <MaterialIcons name="account-balance" size={18} color={accountId ? '#4f46e5' : '#94a3b8'} />
                            <Text style={{ fontSize: 15, fontWeight: '600', color: accountId ? '#1e293b' : '#94a3b8' }}>
                                {selectedDebitAccount ? selectedDebitAccount.name : 'Nenhuma (opcional)'}
                            </Text>
                            {accountId && <Text style={{ fontSize: 12, fontWeight: '600', color: '#94a3b8' }}>{ACCOUNT_TYPE_LABELS[selectedDebitAccount!.type] ?? selectedDebitAccount!.type}</Text>}
                        </View>
                        <MaterialIcons name={isDebitAccountOpen ? 'expand-less' : 'expand-more'} size={24} color="#64748b" />
                    </Pressable>
                    {isDebitAccountOpen && (
                        <Modal visible={isDebitAccountOpen} transparent animationType="fade" onRequestClose={() => setIsDebitAccountOpen(false)}>
                            <View style={{ flex: 1, backgroundColor: 'rgba(15, 23, 42, 0.4)', justifyContent: 'center', padding: 24 }}>
                                <View style={{ backgroundColor: 'white', borderRadius: 32, padding: 16, maxHeight: '80%' }}>
                                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, paddingHorizontal: 8 }}>
                                        <Text style={{ fontSize: 18, fontWeight: '900', color: '#1e293b' }}>Conta para Débito</Text>
                                        <Pressable onPress={() => setIsDebitAccountOpen(false)} style={{ padding: 4 }}>
                                            <MaterialIcons name="close" size={24} color="#94a3b8" />
                                        </Pressable>
                                    </View>
                                    <ScrollView showsVerticalScrollIndicator={false}>
                                        <Pressable
                                            onPress={() => { setAccountId(''); setIsDebitAccountOpen(false); Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); }}
                                            style={{ flexDirection: 'row', alignItems: 'center', padding: 16, backgroundColor: !accountId ? '#f1f5f9' : 'transparent', borderRadius: 16, borderWidth: 1, borderColor: !accountId ? '#e2e8f0' : 'transparent', marginBottom: 8 }}
                                        >
                                            <MaterialIcons name="block" size={22} color={!accountId ? '#4f46e5' : '#94a3b8'} style={{ marginRight: 14 }} />
                                            <Text style={{ fontSize: 16, fontWeight: '700', color: !accountId ? '#4f46e5' : '#475569', flex: 1 }}>Nenhuma</Text>
                                            {!accountId && <MaterialIcons name="check" size={20} color="#4f46e5" />}
                                        </Pressable>
                                        {accounts.map(acc => (
                                            <Pressable
                                                key={acc.id}
                                                onPress={() => { setAccountId(acc.id); setIsDebitAccountOpen(false); Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); }}
                                                style={{ flexDirection: 'row', alignItems: 'center', padding: 16, backgroundColor: accountId === acc.id ? '#f1f5f9' : 'transparent', borderRadius: 16, borderWidth: 1, borderColor: accountId === acc.id ? '#e2e8f0' : 'transparent', marginBottom: 8 }}
                                            >
                                                <MaterialIcons name="account-balance" size={22} color={accountId === acc.id ? '#4f46e5' : '#94a3b8'} style={{ marginRight: 14 }} />
                                                <Text style={{ fontSize: 16, fontWeight: '700', color: accountId === acc.id ? '#4f46e5' : '#475569', flex: 1 }}>{acc.name}</Text>
                                                <Text style={{ fontSize: 12, fontWeight: '600', color: accountId === acc.id ? '#4f46e5' : '#94a3b8', marginRight: 8 }}>{ACCOUNT_TYPE_LABELS[acc.type] ?? acc.type}</Text>
                                                {accountId === acc.id && <MaterialIcons name="check" size={20} color="#4f46e5" />}
                                            </Pressable>
                                        ))}
                                    </ScrollView>
                                </View>
                            </View>
                        </Modal>
                    )}

                    <View style={styles.row}>
                        <Pressable onPress={onCancel} style={styles.btnCancel}>
                            <Text style={styles.btnCancelText}>Cancelar</Text>
                        </Pressable>
                        <Pressable onPress={onSave} style={[styles.btnSave, { backgroundColor: '#9333ea' }]} disabled={saving}>
                            {saving ? <ActivityIndicator color="white" size="small" /> : <Text style={styles.btnSaveText}>Salvar</Text>}
                        </Pressable>
                    </View>
                </View>
            </KeyboardAvoidingView>
        </Modal>
    );
}

// ─── Card Invoice Section Component ────────────────────────────────────

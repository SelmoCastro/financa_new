import React, { useState, useEffect, useCallback } from 'react';
import { View, Text, ScrollView, RefreshControl, Pressable, ActivityIndicator, Modal, TextInput, Alert, Platform, Linking, DeviceEventEmitter } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { getCategoryEmoji } from '../../utils/categoryIcons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import api from '../../services/api';
import { useTransactions } from '../../hooks/useTransactions';
import { useCurrency } from '../../context/CurrencyContext';
import { useAuth } from '../../context/AuthContext';
import { useNetworkStatus } from '../../context/NetworkContext';
import { offlineBudgetQueue, OfflineBudget } from '../../services/offlineBudgetQueue';
import { parseCurrencyToNumber, formatCurrencyAmount, formatCurrencyInput } from '../../utils/currencyUtils';
import { Budget } from '../../types';
import * as Haptics from 'expo-haptics';

const getCategoryGroup = (name: string, type: 'INCOME' | 'EXPENSE') => {
    if (type === 'INCOME') return 'Entradas (Rendas)';

    const needs = ['Moradia', 'Contas Residenciais', 'Mercado / Padaria', 'Transporte Fixo', 'Combustível / Gasolina', 'Saúde e Farmácia', 'Educação', 'Impostos Anuais e Seguros', 'Impostos Mensais'];
    const desires = ['Restaurante / Delivery', 'Transporte App', 'Lazer / Assinaturas', 'Compras / Vestuário', 'Cuidados Pessoais', 'Cuidados com Pets', 'Viagens'];
    const goals = ['Aplicações / Poupança', 'Pagamento de Dívidas'];

    if (needs.includes(name)) return 'Necessidades (Essencial)';
    if (desires.includes(name)) return 'Desejos (Estilo de Vida)';
    if (goals.includes(name)) return 'Objetivos (Quitação e Reserva)';

    return 'Outras Despesas';
};

export default function BudgetsScreen() {

    const insets = useSafeAreaInsets();
    const { isPrivacyEnabled, togglePrivacy } = useTransactions();
    const { formatCurrency, currencySymbol, locale } = useCurrency();
    const { user } = useAuth();
    const { isOnline } = useNetworkStatus();
    const [budgets, setBudgets] = useState<OfflineBudget[]>([]);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [modalVisible, setModalVisible] = useState(false);
    const [editingBudget, setEditingBudget] = useState<Budget | null>(null);

    // Form
    const [categoryId, setCategoryId] = useState('');
    const [selectedCat, setSelectedCat] = useState<any>(null);
    const [amount, setAmount] = useState('');
    const [categories, setCategories] = useState<any[]>([]);
    const [isCategoryPickerOpen, setIsCategoryPickerOpen] = useState(false);
    const isFree = user?.plan !== 'premium';
    const isBudgetLimitReached = isFree && budgets.length >= 3;

    const mergePendingBudgets = useCallback(async (remoteBudgets: Budget[] = []) => {
        const [pending, deletedIds] = await Promise.all([
            offlineBudgetQueue.getPendingOptimisticBudgets(),
            offlineBudgetQueue.getDeletedBudgetIds(),
        ]);
        const deletedSet = new Set(deletedIds);
        const pendingCategoryIds = new Set(pending.map(item => item.categoryId));
        const pendingIds = new Set(pending.map(item => item.id));
        const visibleRemote = remoteBudgets.filter(item => !deletedSet.has(item.id) && !pendingIds.has(item.id) && !pendingCategoryIds.has(item.categoryId));
        setBudgets([...pending, ...visibleRemote]);
    }, []);

    const applyOptimisticBudget = useCallback((budget: OfflineBudget) => {
        setBudgets(prev => [budget, ...prev.filter(item => item.id !== budget.id && item.categoryId !== budget.categoryId)]);
    }, []);

    const fetchBudgets = async () => {
        try {
            const [bRes, cRes] = await Promise.allSettled([
                api.get('/budgets'),
                api.get('/categories')
            ]);

            if (bRes.status === 'fulfilled') {
                await mergePendingBudgets(bRes.value.data);
            } else {
                await mergePendingBudgets([]);
            }
            if (cRes.status === 'fulfilled') {
                setCategories(cRes.value.data);
            }

            if (bRes.status === 'rejected' && cRes.status === 'rejected') {
                throw bRes.reason || cRes.reason;
            }
        } catch (error) {
            console.error('Erro ao buscar dados:', error);
            Alert.alert('Erro', 'Não foi possível carregar os dados.');
        } finally {
            setLoading(false);
            setRefreshing(false);
        }
    };

    const groupedCategories = React.useMemo(() => {
        const groups: Record<string, any[]> = {
            'Entradas (Rendas)': [],
            'Necessidades (Essencial)': [],
            'Desejos (Estilo de Vida)': [],
            'Objetivos (Quitação e Reserva)': [],
            'Outras Despesas': []
        };

        categories.forEach(cat => {
            const groupName = getCategoryGroup(cat.name, cat.type as any);
            if (groups[groupName]) {
                groups[groupName].push(cat);
            }
        });

        return Object.entries(groups)
            .filter(([_, items]) => items.length > 0)
            .map(([name, items]) => ({ name, items }));
    }, [categories]);

    useEffect(() => {
        fetchBudgets();
        const sub = DeviceEventEmitter.addListener(offlineBudgetQueue.syncEvent, () => {
            fetchBudgets();
        });
        return () => sub.remove();
    }, []);

    const onRefresh = useCallback(() => {
        setRefreshing(true);
        fetchBudgets();
    }, []);

    const handleSave = async () => {
        if (!categoryId || !amount) {
            Alert.alert('Atenção', 'Preencha todos os campos.');
            return;
        }

        const rawAmount = parseCurrencyToNumber(amount);
        if (isNaN(rawAmount) || rawAmount <= 0) {
            Alert.alert('Atenção', 'Valor inválido.');
            return;
        }

        const payload = { categoryId, amount: rawAmount, categoryObj: selectedCat || categories.find(c => c.id === categoryId) };

        if (!isOnline) {
            try {
                const optimistic = editingBudget
                    ? await offlineBudgetQueue.queueBudgetUpdate(editingBudget, payload)
                    : await offlineBudgetQueue.queueBudgetCreate(payload);
                applyOptimisticBudget(optimistic);
                setModalVisible(false);
                setEditingBudget(null);
                setCategoryId('');
                setAmount('');
                Alert.alert('Salvo offline', 'O orçamento foi salvo no aparelho e será sincronizado quando a internet voltar.');
            } catch (error) {
                console.error('Erro ao salvar orçamento offline:', error);
                Alert.alert('Erro', 'Não foi possível salvar o orçamento offline.');
            }
            return;
        }

        try {
            if (editingBudget) {
                await api.patch(`/budgets/${editingBudget.id}`, { categoryId, amount: rawAmount });
            } else {
                await api.post('/budgets', { categoryId, amount: rawAmount });
            }
            setModalVisible(false);
            setEditingBudget(null);
            setCategoryId('');
            setAmount('');
            fetchBudgets();
            Alert.alert('Sucesso', 'Orçamento salvo!');
        } catch (error: any) {
            const status = error?.response?.status;
            const code = error?.code;
            if (error?.code === 'ERR_CANCELED') return;            const isNetworkError = !status || code === 'ERR_NETWORK' || code === 'ECONNABORTED' || String(error?.message || '').toLowerCase().includes('network');
            if (isNetworkError) {
                try {
                    const optimistic = editingBudget
                        ? await offlineBudgetQueue.queueBudgetUpdate(editingBudget, payload)
                        : await offlineBudgetQueue.queueBudgetCreate(payload);
                    applyOptimisticBudget(optimistic);
                    const syncResult = await offlineBudgetQueue.syncPendingBudgetQueue();
                    setModalVisible(false);
                    setEditingBudget(null);
                    setCategoryId('');
                    setAmount('');
                    Alert.alert(syncResult.synced > 0 ? 'Sucesso' : 'Salvo offline', syncResult.synced > 0 ? 'Orçamento salvo!' : 'O orçamento será sincronizado quando a conexão estabilizar.');
                    return;
                } catch (offlineError) {
                    console.error('Erro ao salvar orçamento offline:', offlineError);
                }
            }
            console.error('Erro ao salvar orçamento:', error);
            Alert.alert('Erro', 'Não foi possível salvar o orçamento.');
        }
    };

    const openEditBudget = (budget: Budget) => {
        setEditingBudget(budget);
        setCategoryId(budget.categoryId);
        setAmount(formatCurrencyAmount(budget.amount, locale));
        setModalVisible(true);
    };

    const handleDeleteBudget = (budget: Budget) => {
        Alert.alert(
            'Excluir Orçamento',
            `Deseja excluir o orçamento "${budget.categoryObj?.name || 'Categoria'}"? Esta ação não pode ser desfeita.`,
            [
                { text: 'Cancelar', style: 'cancel' },
                {
                    text: 'Excluir',
                    style: 'destructive',
                    onPress: async () => {
                        if (!isOnline) {
                            try {
                                await offlineBudgetQueue.queueBudgetDelete(budget);
                                setBudgets(prev => prev.filter(item => item.id !== budget.id));
                                Alert.alert('Salvo offline', 'O orçamento será excluído quando a internet voltar.');
                            } catch (error) {
                                console.error('Erro ao excluir orçamento offline:', error);
                                Alert.alert('Erro', 'Não foi possível salvar a exclusão offline.');
                            }
                            return;
                        }
                        try {
                            await api.delete(`/budgets/${budget.id}`);
                            fetchBudgets();
                            Alert.alert('Sucesso', 'Orçamento excluído!');
                        } catch (error: any) {
                            const status = error?.response?.status;
                            const code = error?.code;
                            if (error?.code === 'ERR_CANCELED') return;                            const isNetworkError = !status || code === 'ERR_NETWORK' || code === 'ECONNABORTED' || String(error?.message || '').toLowerCase().includes('network');
                            if (isNetworkError) {
                                try {
                                    await offlineBudgetQueue.queueBudgetDelete(budget);
                                    setBudgets(prev => prev.filter(item => item.id !== budget.id));
                                    Alert.alert('Salvo offline', 'A exclusão será sincronizada quando a conexão estabilizar.');
                                    return;
                                } catch (offlineError) {
                                    console.error('Erro ao excluir orçamento offline:', offlineError);
                                }
                            }
                            console.error('Erro ao excluir orçamento:', error);
                            Alert.alert('Erro', 'Não foi possível excluir o orçamento.');
                        }
                    }
                }
            ]
        );
    };

    const getProgressColor = (percentage: number) => {
        if (percentage >= 100) return 'bg-rose-50 dark:bg-rose-950/40';
        if (percentage >= 80) return 'bg-amber-400';
        return 'bg-emerald-50 dark:bg-emerald-950/40';
    };

    const formatValue = (value: number | undefined | null) => {
        if (isPrivacyEnabled) return '••••';
        return formatCurrency(Number(value) || 0);
    };

    return (
        <View className="flex-1 bg-slate-50 dark:bg-slate-950">
            <ScrollView
                contentContainerStyle={{ paddingBottom: 100 }}
                refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
            >
                <View className="bg-white dark:bg-slate-900 p-6 pt-12 rounded-b-3xl shadow-sm mb-6" style={{ paddingTop: insets.top + 20 }}>
                    <View className="flex-row justify-between items-center">
                        <View>
                            <LinkHeader title="Orçamentos" subtitle="Controle seus gastos mensais" isPrivacyEnabled={isPrivacyEnabled} togglePrivacy={togglePrivacy} />
                        </View>
                        <View className="rounded-full overflow-hidden shadow-lg shadow-indigo-200">
                            <Pressable
                                onPress={() => {
                                    if (isBudgetLimitReached) {
                                        Alert.alert(
                                            'Plano Gratuito',
                                            'O plano Free permite apenas 3 orçamentos. Faça upgrade para Premium para criar mais orçamentos.',
                                            [
                                                { text: 'Entendi', style: 'cancel' },
                                                { text: 'Ver Premium', onPress: () => Linking.openURL('https://finanzaai.tech/premium') },
                                            ]
                                        );
                                        return;
                                    }
                                    setModalVisible(true); Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                                }}
                                android_ripple={{ color: 'rgba(255,255,255,0.3)' }}
                                className="bg-indigo-600 p-3"
                            >
                                <MaterialIcons name={isBudgetLimitReached ? 'lock' : 'add'} size={24} color="white" />
                            </Pressable>
                        </View>
                    </View>
                </View>

                {isBudgetLimitReached && (
                    <View className="px-4 mb-4">
                        <View className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex-row items-center gap-3">
                            <MaterialIcons name="lock-outline" size={20} color="#f59e0b" />
                            <View className="flex-1">
                                <Text className="text-xs font-black text-amber-700 dark:text-amber-300 uppercase tracking-wider">Limite do plano Free</Text>
                                <Text className="text-xs font-medium text-amber-600 mt-1">Você já usa os 3 orçamentos incluídos no Free. Para criar mais tetos, faça upgrade.</Text>
                            </View>
                            <Pressable onPress={() => Linking.openURL('https://finanzaai.tech/premium')} className="bg-amber-500 px-3 py-2 rounded-xl">
                                <Text className="text-white text-xs font-black uppercase">Upgrade</Text>
                            </Pressable>
                        </View>
                    </View>
                )}

                {loading ? (
                    <ActivityIndicator size="large" color="#4f46e5" className="mt-10" />
                ) : budgets.length === 0 ? (
                    <View className="items-center justify-center py-20 px-6">
                        <View className="w-16 h-16 bg-slate-100 dark:bg-slate-800 rounded-full items-center justify-center mb-4">
                            <MaterialIcons name="savings" size={32} color="#cbd5e1" />
                        </View>
                        <Text className="text-slate-900 dark:text-white font-bold text-lg mb-2">Nenhum orçamento</Text>
                        <Text className="text-slate-500 dark:text-slate-400 text-center">Defina tetos de gastos para suas categorias.</Text>
                    </View>
                ) : (
                    <View className="px-4 space-y-4">
                        {budgets.map(budget => (
                            <View key={budget.categoryId} className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm">
                                {/* header */}
                                <View className="flex-row justify-between items-center mb-3">
                                    <Text className="text-lg font-bold text-slate-700 dark:text-slate-100">{budget.categoryObj?.name || 'Categoria'}</Text>
                                    {budget.pendingSync && (
                                        <View className="bg-amber-100 dark:bg-amber-950/40 px-2 py-0.5 rounded-full mt-1 self-start">
                                            <Text className="text-amber-700 dark:text-amber-300 text-[10px] font-black uppercase">Pendente</Text>
                                        </View>
                                    )}
                                    <View className="items-end">
                                        <Text className="text-xs text-slate-400 dark:text-slate-500 font-bold uppercase">Gasto: {formatValue(budget.spent)}</Text>
                                        <Text className="text-xs text-slate-400 dark:text-slate-500 font-bold uppercase mt-1">Teto</Text>
                                        <Text className="text-lg font-black text-indigo-600">{formatValue(budget.amount)}</Text>
                                    </View>
                                </View>

                                <View className="h-3 w-full bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden mb-2">
                                    <View
                                        className={`h-full ${getProgressColor(budget.percentage)}`}
                                        style={{ width: `${Math.min(budget.percentage, 100)}%` }}
                                    />
                                </View>

                                <View className="flex-row justify-between">
                                    <Text className={`text-xs font-bold ${budget.isOverBudget ? 'text-rose-500' : 'text-emerald-500'}`}>
                                        {budget.isOverBudget ? 'Orçamento Estourado!' : 'Dentro do limite'}
                                    </Text>
                                    <Text className="text-xs font-bold text-slate-400 dark:text-slate-500">
                                        {budget.percentage.toFixed(1)}% usado
                                    </Text>
                                </View>

                                {isBudgetLimitReached && (
                                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginBottom: 8 }}>
                                        <MaterialIcons name="lock-outline" size={14} color="#f59e0b" />
                                        <Text style={{ fontSize: 11, fontWeight: '700', color: '#f59e0b', textTransform: 'uppercase', letterSpacing: 0.5 }}>Somente leitura</Text>
                                    </View>
                                )}

                                <View className="flex-row justify-between mt-3 pt-3 border-t border-slate-100 dark:border-slate-800">
                                    <Pressable
                                        onPress={() => {
                                            if (isBudgetLimitReached) {
                                                Alert.alert('Plano Gratuito', 'Edição disponível apenas no plano Premium.', [{ text: 'Entendi' }, { text: 'Ver Premium', onPress: () => Linking.openURL('https://finanzaai.tech/premium') }]);
                                                return;
                                            }
                                            openEditBudget(budget);
                                            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                                        }}
                                        className={`flex-1 flex-row items-center justify-center py-2.5 rounded-xl bg-indigo-50 dark:bg-indigo-950/40 mr-2 ${isBudgetLimitReached ? 'opacity-50' : ''}`}
                                    >
                                        <MaterialIcons name="edit" size={18} color="#4f46e5" />
                                        <Text className="text-indigo-600 font-bold text-xs ml-2">Editar</Text>
                                    </Pressable>
                                    <Pressable
                                        onPress={() => {
                                            if (isBudgetLimitReached) {
                                                Alert.alert('Plano Gratuito', 'Exclusão disponível apenas no plano Premium.', [{ text: 'Entendi' }, { text: 'Ver Premium', onPress: () => Linking.openURL('https://finanzaai.tech/premium') }]);
                                                return;
                                            }
                                            handleDeleteBudget(budget);
                                            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                                        }}
                                        className={`flex-1 flex-row items-center justify-center py-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 ${isBudgetLimitReached ? 'opacity-50' : ''}`}
                                    >
                                        <MaterialIcons name="delete-outline" size={18} color="#ef4444" />
                                        <Text className="text-rose-600 font-bold text-xs ml-2">Excluir</Text>
                                    </Pressable>
                                </View>
                            </View>
                        ))}
                    </View>
                )}
            </ScrollView>

            <Modal
                animationType="slide"
                transparent={true}
                visible={modalVisible}
                onRequestClose={() => setModalVisible(false)}
            >
                <View className="flex-1 justify-end bg-slate-900/50 dark:bg-black/70">
                    <View className="bg-white dark:bg-slate-900 rounded-t-3xl p-6">
                        <View className="flex-row justify-between items-center mb-6">
                            <Text className="text-xl font-bold text-slate-800 dark:text-white">{editingBudget ? 'Editar Orçamento' : 'Novo Orçamento'}</Text>
                            <View className="rounded-full overflow-hidden bg-slate-100 dark:bg-slate-800">
                                <Pressable
                                    onPress={() => {
                                        setModalVisible(false);
                                        setEditingBudget(null);
                                        setCategoryId('');
                                        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                                    }}
                                    className="p-2"
                                    android_ripple={{ color: 'rgba(0,0,0,0.1)' }}
                                >
                                    <MaterialIcons name="close" size={20} color="#64748b" />
                                </Pressable>
                            </View>
                        </View>

                        <View className="space-y-4 mb-6">
                            <View>
                                <Text className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase mb-2">Categoria</Text>
                                <Pressable
                                    onPress={() => setIsCategoryPickerOpen(true)}
                                    className="w-full p-4 bg-slate-50 dark:bg-slate-950 rounded-2xl flex-row justify-between items-center"
                                >
                                    <Text className={`font-bold ${categoryId ? 'text-slate-700 dark:text-slate-100' : 'text-slate-400 dark:text-slate-500'}`}>
                                        {categoryId ? categories.find(c => c.id === categoryId)?.name || 'Selecione uma categoria' : 'Selecione uma categoria'}
                                    </Text>
                                    <MaterialIcons name="keyboard-arrow-down" size={20} color="#64748b" />
                                </Pressable>
                            </View>
                            <View>
                                <Text className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase mb-2">Teto Mensal ({currencySymbol})</Text>
                                <TextInput
                                    value={amount}
                                    onChangeText={(text) => setAmount(formatCurrencyInput(text, locale))}
                                    keyboardType="numeric"
                                    className="w-full p-4 bg-slate-50 dark:bg-slate-950 rounded-2xl font-bold text-slate-700 dark:text-slate-100"
                                    placeholder="0,00"
                                />
                            </View>
                        </View>

                        <View className="rounded-2xl overflow-hidden shadow-lg shadow-indigo-200 mb-4">
                            <Pressable
                                onPress={() => { handleSave(); Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium); }}
                                android_ripple={{ color: 'rgba(255,255,255,0.3)' }}
                                className="w-full bg-indigo-600 py-4 items-center"
                            >
                                <Text className="text-white font-bold text-lg">{editingBudget ? 'Atualizar Orçamento' : 'Salvar Orçamento'}</Text>
                            </Pressable>
                        </View>
                    </View>
                </View>

                {/* Category Picker Overlay */}
                <Modal visible={isCategoryPickerOpen} transparent animationType="fade">
                    <View style={{ flex: 1, backgroundColor: 'rgba(15, 23, 42, 0.4)', justifyContent: 'center', padding: 24 }}>
                        <View style={{ backgroundColor: 'white', borderRadius: 32, padding: 16, maxHeight: '80%' }}>
                            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, paddingHorizontal: 8 }}>
                                <Text style={{ fontSize: 18, fontWeight: '900', color: '#1e293b' }}>Escolher Categoria</Text>
                                <Pressable onPress={() => setIsCategoryPickerOpen(false)} style={{ padding: 4 }}>
                                    <MaterialIcons name="close" size={24} color="#94a3b8" />
                                </Pressable>
                            </View>
                            <ScrollView showsVerticalScrollIndicator={false}>
                                {groupedCategories.map(group => (
                                    <View key={group.name} style={{ marginBottom: 20 }}>
                                        <Text style={{ fontSize: 10, fontWeight: '900', color: '#94a3b8', textTransform: 'uppercase', letterSpacing: 1.5, marginBottom: 12, paddingHorizontal: 8 }}>{group.name}</Text>
                                        <View style={{ gap: 8 }}>
                                            {group.items.map(cat => (
                                                <Pressable
                                                    key={cat.id}
                                                    onPress={() => {
                                                        setCategoryId(cat.id);
                                                        setSelectedCat(cat);
                                                        setIsCategoryPickerOpen(false);
                                                        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                                                    }}
                                                    style={{
                                                        flexDirection: 'row',
                                                        alignItems: 'center',
                                                        padding: 16,
                                                        backgroundColor: categoryId === cat.id ? '#f1f5f9' : 'transparent',
                                                        borderRadius: 16,
                                                        borderWidth: 1,
                                                        borderColor: categoryId === cat.id ? '#e2e8f0' : 'transparent'
                                                    }}
                                                >
                                                    <Text style={{ fontSize: 18, marginRight: 12 }}>{getCategoryEmoji(cat.icon)}</Text>
                                                    <Text style={{ fontSize: 16, fontWeight: '700', color: categoryId === cat.id ? '#4f46e5' : '#475569', flex: 1 }}>{cat.name}</Text>
                                                    {categoryId === cat.id && <MaterialIcons name="check" size={20} color="#4f46e5" />}
                                                </Pressable>
                                            ))}
                                        </View>
                                    </View>
                                ))}
                            </ScrollView>
                        </View>
                    </View>
                </Modal>
            </Modal>
        </View>
    );
}

// Helper component for Header to avoid duplication
const LinkHeader = ({ title, subtitle, isPrivacyEnabled, togglePrivacy }: any) => (
    <View>
        <View className="flex-row items-center gap-3">
            <Text className="text-2xl font-bold text-slate-800 dark:text-white">{title}</Text>
            <View className="rounded-lg overflow-hidden bg-slate-100 dark:bg-slate-800">
                <Pressable
                    onPress={() => { togglePrivacy(); Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); }}
                    android_ripple={{ color: 'rgba(0,0,0,0.1)' }}
                    className="p-1 px-2"
                >
                    <MaterialIcons name={isPrivacyEnabled ? "visibility-off" : "visibility"} size={16} color="#64748b" />
                </Pressable>
            </View>
        </View>
        <Text className="text-slate-500 dark:text-slate-400 text-sm">{subtitle}</Text>
    </View>
);

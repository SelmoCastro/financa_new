import React, { useMemo } from 'react';
import { Modal, Pressable, ScrollView, Text, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { MaterialIcons } from '@expo/vector-icons';
import { getCategoryEmoji } from '../../utils/categoryIcons';
import { styles } from './transactionModalStyles';

export interface TransactionCategory {
    id: string;
    name: string;
    type: string;
    icon?: string;
}

interface TransactionCategoryPickerProps {
    category: string;
    categories: TransactionCategory[];
    type: 'INCOME' | 'EXPENSE';
    isCategoryOpen: boolean;
    setIsCategoryOpen: (open: boolean) => void;
    onSelect: (category: TransactionCategory) => void;
}

const getCategoryGroup = (name: string, type: string) => {
    if (type === 'INCOME') return 'Entradas (Rendas)';

    const needs = ['Moradia', 'Contas Residenciais', 'Mercado / Padaria', 'Transporte Fixo', 'Combustível / Gasolina', 'Saúde e Farmácia', 'Educação', 'Impostos Anuais e Seguros', 'Impostos Mensais'];
    const desires = ['Restaurante / Delivery', 'Transporte App', 'Lazer / Assinaturas', 'Compras / Vestuário', 'Cuidados Pessoais', 'Cuidados com Pets', 'Viagens'];
    const goals = ['Aplicações / Poupança', 'Pagamento de Dívidas'];

    if (needs.includes(name)) return 'Necessidades (Essencial)';
    if (desires.includes(name)) return 'Desejos (Estilo de Vida)';
    if (goals.includes(name)) return 'Objetivos (Quitação e Reserva)';

    return 'Outras Despesas';
};

export function TransactionCategoryPicker({
    category, categories, type, isCategoryOpen, setIsCategoryOpen, onSelect,
}: TransactionCategoryPickerProps) {
    const groupedCategories = useMemo(() => {
        const groups: Record<string, TransactionCategory[]> = {
            'Entradas (Rendas)': [],
            'Necessidades (Essencial)': [],
            'Desejos (Estilo de Vida)': [],
            'Objetivos (Quitação e Reserva)': [],
            'Outras Despesas': []
        };

        categories.forEach(cat => {
            const groupName = getCategoryGroup(cat.name, cat.type);
            if (groups[groupName]) {
                groups[groupName].push(cat);
            }
        });

        // Filter groups by transaction type
        const filteredGroups = Object.entries(groups)
            .filter(([name, items]) => {
                if (items.length === 0) return false;
                if (type === 'INCOME') return name === 'Entradas (Rendas)';
                return name !== 'Entradas (Rendas)';
            })
            .map(([name, items]) => ({ name, items }));

        return filteredGroups;
    }, [categories, type]);

    return (
        <View style={[styles.inputSection, { zIndex: isCategoryOpen ? 999 : 1 }]}>
            <Text style={styles.sectionLabel}>Categoria</Text>
            <Pressable
                onPress={() => { setIsCategoryOpen(!isCategoryOpen); Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); }}
                style={[styles.selectInput, isCategoryOpen && styles.selectInputActive]}
            >
                <View style={styles.selectInputContent}>
                    <View style={styles.selectInputLabelRow}>
                        <MaterialIcons
                            name="category"
                            size={18}
                            color={category ? '#4f46e5' : '#94a3b8'}
                        />
                        <Text style={[styles.selectInputText, !category && styles.selectInputPlaceholder]}>
                            {category || 'Selecione uma categoria'}
                        </Text>
                    </View>
                    <MaterialIcons
                        name={isCategoryOpen ? "expand-less" : "expand-more"}
                        size={24}
                        color="#64748b"
                    />
                </View>
            </Pressable>
            {isCategoryOpen && (
                <Modal visible={isCategoryOpen} transparent animationType="fade" onRequestClose={() => setIsCategoryOpen(false)}>
                    <View style={{ flex: 1, backgroundColor: 'rgba(15, 23, 42, 0.4)', justifyContent: 'center', padding: 24 }}>
                        <View style={{ backgroundColor: 'white', borderRadius: 32, padding: 16, maxHeight: '80%' }}>
                            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, paddingHorizontal: 8 }}>
                                <Text style={{ fontSize: 18, fontWeight: '900', color: '#1e293b' }}>Escolher Categoria</Text>
                                <Pressable onPress={() => setIsCategoryOpen(false)} style={{ padding: 4 }}>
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
                                                        onSelect(cat);
                                                        setIsCategoryOpen(false);
                                                        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                                                    }}
                                                    style={{
                                                        flexDirection: 'row',
                                                        alignItems: 'center',
                                                        padding: 16,
                                                        backgroundColor: category === cat.name ? '#f1f5f9' : 'transparent',
                                                        borderRadius: 16,
                                                        borderWidth: 1,
                                                        borderColor: category === cat.name ? '#e2e8f0' : 'transparent'
                                                    }}
                                                >
                                                    <Text style={{ fontSize: 18, marginRight: 12 }}>{getCategoryEmoji(cat.icon)}</Text>
                                                    <Text style={{ fontSize: 16, fontWeight: '700', color: category === cat.name ? '#4f46e5' : '#475569', flex: 1 }}>{cat.name}</Text>
                                                    {category === cat.name && <MaterialIcons name="check" size={20} color="#4f46e5" />}
                                                </Pressable>
                                            ))}
                                        </View>
                                    </View>
                                ))}
                            </ScrollView>
                        </View>
                    </View>
                </Modal>
            )}
        </View>
    );
}

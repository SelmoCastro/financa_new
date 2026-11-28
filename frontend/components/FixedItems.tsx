/**
 * Componente reutilizável do frontend; encapsula uma parte relevante da interface dentro do domínio de componentes reutilizáveis da interface.
 */
import React, { useState } from 'react';
import { Anchor, Check, Info, X } from 'lucide-react';
import { Transaction, TransactionType } from '../types';
import { useCurrency } from '../context/CurrencyContext';
import { parseFlexibleCurrency } from '../utils/currency';
import { formatCurrencyAmount, formatCurrencyInput } from '../utils/currencyInput';

interface FixedItemData {
    name: string;
    amount: number;
    type: TransactionType;
    day: number;
    lastSeen: string;
    lastTransactionId: string;
    category: string;
}

interface FixedItemsProps {
    items: FixedItemData[];
    onUpdateTransaction: (tx: Transaction) => void;
    onDeleteTransaction: (id: string) => void;
    transactions: Transaction[]; // Needed to find original tx to update
}

export const FixedItems: React.FC<FixedItemsProps> = ({ items, onUpdateTransaction, onDeleteTransaction, transactions }) => {
    const [editingId, setEditingId] = useState<string | null>(null);
    const [editForm, setEditForm] = useState({ name: '', day: '', amount: '' });
    const { formatCurrency, locale } = useCurrency();

    const handleEditClick = (item: FixedItemData) => {
        setEditingId(item.lastTransactionId);
        setEditForm({
            name: item.name,
            day: item.day.toString(),
            amount: formatCurrencyAmount(item.amount, locale)
        });
    };

    const handleSave = (item: FixedItemData) => {
        const originalTx = transactions.find(t => t.id === item.lastTransactionId);
        if (!originalTx) return;

        const newAmount = parseFlexibleCurrency(editForm.amount);
        const newDay = parseInt(editForm.day);

        if (isNaN(newAmount) || newAmount <= 0) {
            alert('Valor inválido');
            return;
        }
        if (isNaN(newDay) || newDay < 1 || newDay > 31) {
            alert('Dia inválido (1-31)');
            return;
        }
        if (!editForm.name.trim()) {
            alert('Nome é obrigatório');
            return;
        }

        // Update Date keeping the same month/year but changing the day
        const newDate = new Date(originalTx.date);
        newDate.setDate(newDay);

        onUpdateTransaction({
            ...originalTx,
            description: editForm.name,
            amount: newAmount,
            date: newDate.toISOString()
        });
        setEditingId(null);
    };

    const handleDelete = (id: string) => {
        if (confirm('Tem certeza que deseja remover este item fixo? Isso apagará o lançamento mais recente e removerá das previsões futuras.')) {
            onDeleteTransaction(id);
        }
    };

    const handleCancel = () => {
        setEditingId(null);
    };

    return (
        <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
            <div className="bg-white dark:bg-slate-900 p-6 md:p-8 rounded-3xl border border-slate-100 dark:border-slate-800 shadow-sm">
                <div className="flex justify-between items-center mb-6">
                    <div>
                        <h3 className="text-lg font-bold text-slate-800 dark:text-white">Recorrentes</h3>
                        <p className="text-sm text-slate-500 dark:text-slate-400">Gerencie seus valores recorrentes</p>
                    </div>
                    <div className="p-2 bg-cyan-50 dark:bg-cyan-500/10 rounded-lg">
                        <Anchor className="w-5 h-5 text-cyan-600 dark:text-cyan-400" />
                    </div>
                </div>

                <div className="space-y-4">
                    {items.length === 0 ? (
                        <div className="text-center py-12 text-slate-400 dark:text-slate-500">
                            <p>Nenhum item recorrente identificado ainda.</p>
                            <p className="text-xs text-slate-500 dark:text-slate-400 font-medium">Marque transações como "Recorrente" ao criar um lançamento para acompanhar previsões automáticas baseadas no seu histórico real.</p>
                        </div>
                    ) : (
                        <div className="grid gap-4">
                            {items.map((item, idx) => (
                                <div key={`${item.name}-${idx}`} className="p-4 bg-slate-50 dark:bg-slate-800 rounded-2xl border border-slate-100 dark:border-slate-700 transition-all hover:bg-white dark:hover:bg-slate-750 hover:shadow-md hover:border-cyan-100 dark:hover:border-cyan-500/20 group">
                                    {editingId === item.lastTransactionId ? (
                                        <div className="flex flex-col md:flex-row gap-4 items-end md:items-center w-full">
                                            <div className="flex-1 w-full grid grid-cols-1 md:grid-cols-12 gap-3">
                                                <div className="md:col-span-6">
                                                    <label className="text-[10px] uppercase font-bold text-slate-400 dark:text-slate-500 ml-1">Descrição</label>
                                                    <input
                                                        type="text"
                                                        value={editForm.name}
                                                        onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                                                        className="w-full px-3 py-2 text-slate-700 dark:text-white bg-white dark:bg-slate-900 border border-cyan-200 dark:border-cyan-500/20 rounded-lg focus:outline-none focus:ring-2 focus:ring-cyan-500"
                                                        placeholder="Nome"
                                                    />
                                                </div>
                                                <div className="md:col-span-2">
                                                    <label className="text-[10px] uppercase font-bold text-slate-400 dark:text-slate-500 ml-1">Dia</label>
                                                    <input
                                                        type="number"
                                                        min="1" max="31"
                                                        value={editForm.day}
                                                        onChange={(e) => setEditForm({ ...editForm, day: e.target.value })}
                                                        className="w-full px-3 py-2 text-center text-slate-700 dark:text-white bg-white dark:bg-slate-900 border border-cyan-200 dark:border-cyan-500/20 rounded-lg focus:outline-none focus:ring-2 focus:ring-cyan-500"
                                                    />
                                                </div>
                                                <div className="md:col-span-4">
                                                    <label className="text-[10px] uppercase font-bold text-slate-400 dark:text-slate-500 ml-1">Valor</label>
                                                    <input
                                                        type="text"
                                                        inputMode="numeric"
                                                        value={editForm.amount}
                                                        onChange={(e) => setEditForm({ ...editForm, amount: formatCurrencyInput(e.target.value, locale) })}
                                                        className="w-full px-3 py-2 text-right font-bold text-slate-700 dark:text-white bg-white dark:bg-slate-900 border border-cyan-200 dark:border-cyan-500/20 rounded-lg focus:outline-none focus:ring-2 focus:ring-cyan-500"
                                                    />
                                                </div>
                                            </div>
                                            <div className="flex gap-2 shrink-0">
                                                <button onClick={() => handleSave(item)} className="p-2.5 bg-emerald-500 text-white rounded-lg hover:bg-emerald-600 transition-colors shadow-sm" title="Salvar">
                                                    <Check className="w-4 h-4" />
                                                </button>
                                                <button onClick={handleCancel} className="p-2.5 bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300 rounded-lg hover:bg-slate-300 dark:hover:bg-slate-600 transition-colors" title="Cancelar">
                                                    <X className="w-4 h-4" />
                                                </button>
                                            </div>
                                        </div>
                                    ) : (
                                        <div className="flex items-center justify-between">
                                            <div className="flex items-center gap-4">
                                                <div className={`w-12 h-12 rounded-xl flex flex-col items-center justify-center border ${item.type === 'INCOME' ? 'bg-emerald-50 dark:bg-emerald-500/10 border-emerald-100 dark:border-emerald-500/20 text-emerald-600 dark:text-emerald-400' : 'bg-rose-50 dark:bg-rose-500/10 border-rose-100 dark:border-rose-500/20 text-rose-600 dark:text-rose-400'}`}>
                                                    <span className="text-[10px] font-bold uppercase tracking-wide">Dia</span>
                                                    <span className="text-lg font-black leading-none">{item.day}</span>
                                                </div>
                                                <div>
                                                    <h4 className="font-bold text-slate-700 dark:text-slate-200 text-lg">{item.name}</h4>
                                                    <p className="text-xs text-slate-400 dark:text-slate-500 font-medium">{item.category}</p>
                                                </div>
                                            </div>

                                            <div className="flex items-center gap-6">
                                                <span className={`font-black text-lg ${item.type === 'INCOME' ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-700 dark:text-slate-200'}`}>
                                                    {formatCurrency(item.amount)}
                                                </span>
                                                <div className="flex gap-2">
                                                    <button
                                                        onClick={() => handleEditClick(item)}
                                                        className="px-3 py-1.5 text-xs font-semibold text-cyan-600 dark:text-cyan-400 bg-cyan-50 dark:bg-cyan-500/10 hover:bg-cyan-100 dark:hover:bg-cyan-500/20 rounded-lg transition-colors border border-cyan-200 dark:border-cyan-500/20"
                                                    >
                                                        ✏️ Editar
                                                    </button>
                                                    <button
                                                        onClick={() => handleDelete(item.lastTransactionId)}
                                                        className="px-3 py-1.5 text-xs font-semibold text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-500/10 hover:bg-rose-100 dark:hover:bg-rose-500/20 rounded-lg transition-colors border border-rose-200 dark:border-rose-500/20"
                                                    >
                                                        🗑️ Excluir
                                                    </button>
                                                </div>
                                            </div>
                                        </div>
                                    )}
                                </div>
                            ))}
                        </div>
                    )}
                </div>

                <div className="mt-8 p-4 bg-cyan-50/50 dark:bg-cyan-500/10 rounded-2xl border border-cyan-100/50 dark:border-cyan-500/20">
                    <div className="flex gap-3">
                        <Info className="w-5 h-5 text-cyan-500 dark:text-cyan-400 shrink-0 mt-0.5" />
                        <p className="text-xs text-cyan-700 dark:text-cyan-300 leading-relaxed">
                            <strong>Controle Total:</strong> Aqui você edita o lançamento mais recente de cada despesa ou receita recorrente.
                            Alterar o <strong>Nome</strong>, <strong>Dia</strong> ou <strong>Valor</strong> refletirá imediatamente nas suas projeções.
                            Ao <strong>Excluir</strong>, você remove o lançamento atual e o sistema deixará de considerá-lo nas previsões futuras até que apareça novamente.
                        </p>
                    </div>
                </div>
            </div>
        </div>
    );
};

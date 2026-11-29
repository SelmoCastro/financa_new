import { useState } from 'react';
import { Alert } from 'react-native';
import { useNetworkStatus } from '../../context/NetworkContext';
import { useTransactionsContext } from '../../context/TransactionsContext';
import { useOfflineActionGuard } from '../../hooks/useOfflineActionGuard';
import api from '../../services/api';
import { offlineTransactionQueue, type OfflineTransactionPayload } from '../../services/offlineTransactionQueue';
import type { Transaction } from '../../types';
import { parseCurrencyToNumber } from '../../utils/currencyUtils';
import { triggerHaptic } from '../../utils/haptics';

interface TransactionSaveOptions {
    description: string;
    amount: string;
    type: OfflineTransactionPayload['type'];
    category: string;
    selectedCategoryId?: string;
    date: Date;
    isFixed: boolean;
    accountId: string;
    destinationAccountId: string;
    creditCardId: string;
    sharedWithEmail: string;
    transactionToEdit?: Pick<Transaction, 'id' | 'pendingSync' | 'offlineLocalId'> | null;
    onSuccess: () => void;
    onClose: () => void;
}

const mergeTransactions = (current: Transaction[], updated: Transaction[]): Transaction[] => {
    const updatedIds = new Set(updated.map((item) => item.id));
    const updatedOfflineIds = new Set(updated.map((item) => item.offlineLocalId).filter(Boolean));
    return [
        ...updated,
        ...current.filter((item) => !updatedIds.has(item.id) && !updatedOfflineIds.has(item.offlineLocalId)),
    ];
};

export function useTransactionSave({
    description, amount, type, category, selectedCategoryId, date, isFixed,
    accountId, destinationAccountId, creditCardId, sharedWithEmail,
    transactionToEdit, onSuccess, onClose,
}: TransactionSaveOptions) {
    const [loading, setLoading] = useState(false);
    const { ensureOnline } = useOfflineActionGuard();
    const { isOnline } = useNetworkStatus();
    const { setTransactions } = useTransactionsContext();

    const handleSave = async () => {
        const rawAmount = parseCurrencyToNumber(amount);

        if (!description || isNaN(rawAmount) || rawAmount <= 0) {
            Alert.alert('Atenção', 'Preencha descrição e valor corretamente.');
            return;
        }

        if (type === 'TRANSFER') {
            if (!accountId || !destinationAccountId) {
                Alert.alert('Atenção', 'Selecione a conta de origem e destino.');
                return;
            }
            if (accountId === destinationAccountId) {
                Alert.alert('Atenção', 'A conta de origem e destino devem ser diferentes.');
                return;
            }
        } else {
            if (!category) {
                Alert.alert('Atenção', 'Selecione uma categoria.');
                return;
            }
        }

        const payload: OfflineTransactionPayload = type === 'TRANSFER'
            ? {
                type: 'TRANSFER' as const,
                description,
                amount: rawAmount,
                date: date.toISOString(),
                sourceAccountId: accountId,
                destinationAccountId,
            }
            : {
                description,
                amount: rawAmount,
                type,
                categoryId: selectedCategoryId,
                categoryLegacy: category,
                date: date.toISOString(),
                isFixed,
                accountId: accountId || undefined,
                creditCardId: creditCardId || undefined,
                sharedWithEmail: sharedWithEmail.trim() || undefined,
            };

        if (transactionToEdit?.pendingSync && transactionToEdit.offlineLocalId) {
            setLoading(true);
            try {
                const updatedTransactions = await offlineTransactionQueue.updatePendingOfflineMutation(
                    transactionToEdit.offlineLocalId,
                    payload
                );
                setTransactions((prev) => mergeTransactions(prev, updatedTransactions));
                triggerHaptic.success();
                Alert.alert(
                    'Atualizado localmente',
                    type === 'TRANSFER'
                        ? 'A transferência pendente foi atualizada no aparelho e será enviada quando a internet voltar.'
                        : 'O lançamento pendente foi atualizado no aparelho e será enviado quando a internet voltar.'
                );
                onClose();
            } catch (error: any) {
                triggerHaptic.error();
                if (__DEV__) {
                    console.error('Erro ao atualizar lançamento offline:', error?.message || error);
                }
                Alert.alert('Erro', 'Não foi possível atualizar o lançamento pendente.');
            } finally {
                setLoading(false);
            }
            return;
        }

        const canQueueOffline = !transactionToEdit && !isOnline;
        if (canQueueOffline) {
            setLoading(true);
            try {
                const optimisticTransactions = await offlineTransactionQueue.queueOfflineMutation(payload);
                setTransactions((prev) => mergeTransactions(prev, optimisticTransactions));
                triggerHaptic.success();
                Alert.alert(
                    'Salvo offline',
                    type === 'TRANSFER'
                        ? 'A transferência foi salva localmente e será sincronizada quando a internet voltar.'
                        : 'O lançamento foi salvo localmente e será sincronizado quando a internet voltar.'
                );
                onSuccess();
                onClose();
            } catch (error: any) {
                triggerHaptic.error();
                if (__DEV__) {
                    console.error('Erro ao salvar transação offline:', error?.message || error);
                }
                Alert.alert('Erro', 'Não foi possível salvar o lançamento offline.');
            } finally {
                setLoading(false);
            }
            return;
        }

        if (!ensureOnline(transactionToEdit ? 'atualizar esta transação' : 'salvar esta transação')) {
            return;
        }

        setLoading(true);
        try {
            if (type === 'TRANSFER') {
                await api.post('/transactions/transfer', payload);
                Alert.alert('Sucesso', 'Transferência realizada com sucesso!');
                triggerHaptic.success();
                onSuccess();
                onClose();
                return;
            }

            if (transactionToEdit) {
                await api.patch(`/transactions/${transactionToEdit.id}`, payload);
                Alert.alert('Sucesso', 'Transação atualizada com sucesso!');
                triggerHaptic.success();
                onSuccess();
                onClose();
                return;
            }

            await api.post('/transactions', payload);
            Alert.alert('Sucesso', 'Transação salva com sucesso!');
            triggerHaptic.success();
            onSuccess();
            onClose();
        } catch (error: any) {
            const errorCode = error?.code;
            const status = error?.response?.status;
            if (errorCode === 'ERR_CANCELED') return;
            const isNetworkLikeError = !transactionToEdit && type !== 'TRANSFER' && (
                !status ||
                errorCode === 'ERR_NETWORK' ||
                errorCode === 'ECONNABORTED' ||
                String(error?.message || '').toLowerCase().includes('network') ||
                String(error?.message || '').toLowerCase().includes('internet')
            );

            if (isNetworkLikeError) {
                try {
                    const optimisticTransactions = await offlineTransactionQueue.queueOfflineMutation(payload);
                    setTransactions((prev) => mergeTransactions(prev, optimisticTransactions));
                    triggerHaptic.success();

                    // Tenta sincronizar imediatamente — se a rede já tiver voltado,
                    // o sync resolve agora. Se falhar, fica na fila pro próximo
                    // ciclo de reconexão (AuthContext escuta isOnline).
                    const syncResult = await offlineTransactionQueue.syncPendingTransactionQueue();
                    if (syncResult.synced > 0) {
                        Alert.alert(
                            'Sucesso',
                            'Transação salva com sucesso!'
                        );
                    } else {
                        Alert.alert(
                            'Salvo offline',
                            'O lançamento foi guardado no aparelho e será sincronizado automaticamente quando a conexão estabilizar.'
                        );
                    }

                    onSuccess();
                    onClose();
                    return;
                } catch (offlineError: any) {
                    if (__DEV__) {
                        console.error('Falha ao alternar para salvamento offline:', offlineError?.message || offlineError);
                    }
                }
            }

            triggerHaptic.error();
            if (__DEV__) {
                console.error('Erro ao salvar transação:');
                if (status) {
                    console.error('Status:', status);
                }
                console.error('Code:', errorCode);
                console.error('Message:', error?.message);
                console.error('Response data:', error?.response?.data);
            }
            Alert.alert('Erro', 'Não foi possível salvar a transação.');
        } finally {
            setLoading(false);
        }
    };

    return { loading, handleSave };
}

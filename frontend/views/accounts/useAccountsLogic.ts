import { useEffect, useMemo, useRef, useState } from 'react';
import api from '../../services/api';
import type { Account } from '../../types';
import { useToast } from '../../context/ToastContext';
import { useData } from '../../context/DataProvider';

export function useAccountsLogic() {
  const { accounts, isLoading, refreshData } = useData();
  const { addToast } = useToast();
  const [isAccountFormOpen, setIsAccountFormOpen] = useState(false);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [editingAccount, setEditingAccount] = useState<Account | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClick = (event: MouseEvent) => {
      if (openMenuId && menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setOpenMenuId(null);
      }
    };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, [openMenuId]);

  const totalBalance = useMemo(
    () => accounts.reduce((total, account) => total + Number(account.balance), 0),
    [accounts],
  );

  const handleAccountSaved = () => {
    setIsAccountFormOpen(false);
    setEditingAccount(null);
    refreshData();
    addToast(editingAccount ? 'Conta atualizada!' : 'Conta criada!', 'success');
  };

  const handleDeleteAccount = async (id: string, name: string) => {
    if (!confirm(`Tem certeza que deseja excluir a conta '${name}'? Essa ação não pode ser desfeita e pode afetar transações antigas.`)) return;
    setOpenMenuId(null);
    try {
      await api.delete(`/accounts/${id}`);
      addToast('Conta excluída com sucesso!', 'success');
      refreshData();
    } catch (error) {
      console.error('Erro ao excluir conta:', error);
      addToast('Erro ao excluir a conta.', 'error');
    }
  };

  return {
    accounts, isLoading, totalBalance, openMenuId, menuRef, isAccountFormOpen, editingAccount,
    setIsAccountFormOpen, setEditingAccount, setOpenMenuId, handleAccountSaved, handleDeleteAccount,
  };
}

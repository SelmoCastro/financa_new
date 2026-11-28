import { StyleSheet } from 'react-native';

export const accountFormStyles = StyleSheet.create({
    modalOverlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.5)' },
    sheet: { backgroundColor: 'white', borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 24, paddingBottom: 40 },
    handle: { width: 40, height: 4, backgroundColor: '#e2e8f0', borderRadius: 99, alignSelf: 'center', marginBottom: 20 },
    sheetTitle: { fontSize: 20, fontWeight: '800', color: '#1e293b', marginBottom: 20 },
    label: { fontSize: 13, fontWeight: '700', color: '#64748b', marginBottom: 6, textTransform: 'uppercase', letterSpacing: 0.5 },
    input: { backgroundColor: '#f8fafc', borderWidth: 1.5, borderColor: '#e2e8f0', borderRadius: 12, paddingHorizontal: 16, paddingVertical: 12, fontSize: 16, color: '#1e293b', marginBottom: 16 },
    typeChip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20, borderWidth: 1.5, borderColor: '#e2e8f0', backgroundColor: '#f8fafc' },
    typeChipActive: { backgroundColor: '#4f46e5', borderColor: '#4f46e5' },
    typeChipText: { fontSize: 13, fontWeight: '600', color: '#64748b' },
    typeChipTextActive: { color: 'white' },
    row: { flexDirection: 'row', gap: 12, marginTop: 8 },
    btnCancel: { flex: 1, paddingVertical: 14, borderRadius: 14, borderWidth: 1.5, borderColor: '#e2e8f0', alignItems: 'center' },
    btnCancelText: { fontSize: 15, fontWeight: '700', color: '#64748b' },
    btnSave: { flex: 2, paddingVertical: 14, borderRadius: 14, backgroundColor: '#4f46e5', alignItems: 'center', elevation: 4 },
    btnSaveText: { fontSize: 15, fontWeight: '800', color: 'white' },
});

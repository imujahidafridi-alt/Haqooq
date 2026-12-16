import React, { useState } from 'react';
import { Alert, Modal, StyleSheet, Text, TextInput, View } from 'react-native';
import { Button } from '../../../components/ui/Button';
import { Colors } from '../../../utils/Colors';
import { LegalCase } from '../../../types/models';
import { updateCase } from '../../client/services/caseService';

type ResolutionAction = 'request_resolution' | 'confirm_resolution' | 'dispute_resolution' | 'withdraw_resolution';

interface Props {
  legalCase: LegalCase;
  currentUserId: string;
}

const actionLabels: Record<ResolutionAction, string> = {
  request_resolution: 'Request resolution',
  confirm_resolution: 'Confirm resolution',
  dispute_resolution: 'Dispute resolution',
  withdraw_resolution: 'Withdraw request',
};

export const CaseResolutionActions: React.FC<Props> = ({ legalCase, currentUserId }) => {
  const [dialogAction, setDialogAction] = useState<ResolutionAction | null>(null);
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const resolution = legalCase.resolution;
  const isPending = resolution?.status === 'pending';
  const isRequester = resolution?.requestedBy === currentUserId;
  const isDisputed = resolution?.status === 'disputed';
  const needsReason = dialogAction === 'request_resolution' || dialogAction === 'dispute_resolution';

  const closeDialog = () => {
    if (submitting) return;
    setDialogAction(null);
    setReason('');
  };

  const submit = async () => {
    if (!dialogAction || submitting) return;
    if (needsReason && reason.trim().length < 10) {
      Alert.alert('More detail required', 'Enter at least 10 characters.');
      return;
    }

    setSubmitting(true);
    try {
      await updateCase(legalCase.id, dialogAction, needsReason ? { reason: reason.trim() } : {});
      setDialogAction(null);
      setReason('');
      Alert.alert('Case updated', dialogAction === 'confirm_resolution'
        ? 'The matter has been marked resolved.'
        : dialogAction === 'dispute_resolution'
          ? 'The matter remains active and is awaiting admin review.'
          : dialogAction === 'withdraw_resolution'
            ? 'The resolution request has been withdrawn.'
            : 'The resolution request has been sent.');
    } catch (error) {
      Alert.alert('Could not update case', error instanceof Error ? error.message : 'Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  if (legalCase.status !== 'active') return null;

  return (
    <View style={styles.container}>
      {isDisputed ? (
        <View style={styles.disputed}>
          <Text style={styles.disputedTitle}>Disputed - awaiting admin review</Text>
          {!!resolution?.disputeReason && <Text style={styles.disputedReason}>{resolution.disputeReason}</Text>}
        </View>
      ) : isPending ? (
        <View style={styles.actions}>
          <Text style={styles.pendingLabel}>{isRequester ? 'Awaiting the other participant' : 'Resolution requested'}</Text>
          {isRequester ? (
            <Button title="Withdraw" icon="arrow-undo-outline" variant="outline" onPress={() => setDialogAction('withdraw_resolution')} style={styles.actionButton} />
          ) : (
            <>
              <Button title="Confirm" icon="checkmark-circle-outline" onPress={() => setDialogAction('confirm_resolution')} style={styles.actionButton} />
              <Button title="Dispute" icon="alert-circle-outline" variant="danger" onPress={() => setDialogAction('dispute_resolution')} style={styles.actionButton} />
            </>
          )}
          {!!resolution?.reason && <Text style={styles.reason}>Request: {resolution.reason}</Text>}
        </View>
      ) : (
        <Button
          title="Request resolution"
          icon="checkmark-circle-outline"
          variant="outline"
          onPress={() => setDialogAction('request_resolution')}
          style={styles.requestButton}
        />
      )}

      <Modal visible={dialogAction !== null} transparent animationType="fade" onRequestClose={closeDialog}>
        <View style={styles.backdrop}>
          <View style={styles.dialog}>
            <Text style={styles.dialogTitle}>{dialogAction ? actionLabels[dialogAction] : 'Resolution'}</Text>
            {needsReason ? (
              <>
                <Text style={styles.dialogDescription}>
                  {dialogAction === 'dispute_resolution'
                    ? 'Explain why you do not agree that the matter is complete.'
                    : 'Summarize why you consider the matter complete.'}
                </Text>
                <TextInput
                  value={reason}
                  onChangeText={setReason}
                  maxLength={2000}
                  multiline
                  placeholder={dialogAction === 'dispute_resolution' ? 'Reason for disputing' : 'Completion summary'}
                  placeholderTextColor={Colors.textSecondary}
                  style={styles.reasonInput}
                />
              </>
            ) : (
              <Text style={styles.dialogDescription}>
                {dialogAction === 'confirm_resolution'
                  ? 'Confirm the work is complete. This will close the matter.'
                  : 'Withdraw this request. The matter will remain active.'}
              </Text>
            )}
            <View style={styles.dialogActions}>
              <Button title="Cancel" variant="outline" onPress={closeDialog} disabled={submitting} style={styles.dialogButton} />
              <Button
                title={dialogAction ? actionLabels[dialogAction] : 'Continue'}
                variant={dialogAction === 'dispute_resolution' ? 'danger' : 'primary'}
                onPress={() => void submit()}
                disabled={!dialogAction || (needsReason && reason.trim().length < 10)}
                isLoading={submitting}
                style={styles.dialogButton}
              />
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { marginTop: 12 },
  actions: { gap: 8, alignItems: 'flex-start' },
  actionButton: { alignSelf: 'flex-start' },
  requestButton: { alignSelf: 'flex-start' },
  pendingLabel: { color: Colors.textSecondary, fontSize: 13, fontWeight: '600' },
  reason: { color: Colors.textSecondary, fontSize: 12, lineHeight: 18 },
  disputed: { borderWidth: 1, borderColor: '#FCD34D', borderRadius: 10, padding: 12, backgroundColor: '#FFFBEB' },
  disputedTitle: { color: '#92400E', fontSize: 13, fontWeight: '700' },
  disputedReason: { color: '#78350F', fontSize: 12, lineHeight: 18, marginTop: 5 },
  backdrop: { flex: 1, justifyContent: 'center', padding: 20, backgroundColor: 'rgba(15, 23, 42, 0.6)' },
  dialog: { borderRadius: 16, padding: 20, backgroundColor: Colors.surface },
  dialogTitle: { color: Colors.text, fontSize: 18, fontWeight: '700' },
  dialogDescription: { color: Colors.textSecondary, fontSize: 14, lineHeight: 21, marginTop: 12, marginBottom: 12 },
  reasonInput: { minHeight: 110, textAlignVertical: 'top', borderWidth: 1, borderColor: Colors.border, borderRadius: 10, padding: 12, color: Colors.text, fontSize: 14 },
  dialogActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8, marginTop: 16 },
  dialogButton: { flex: 1, paddingHorizontal: 10 },
});

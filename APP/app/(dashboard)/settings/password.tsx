import React, { useState, useCallback } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, ViewStyle, TextStyle } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { ArrowLeft, Lock, ShieldCheck, Mail, CheckCircle2 } from 'lucide-react-native';
import { theme } from '~/constants/theme';
import { BaseButton } from '~/components/ui/BaseButton';
import { BaseInput } from '~/components/ui/BaseInput';
import { useAuth } from '~/context/AuthContext';
import { useFeedback } from '~/context/FeedbackContext';
import { useLanguage } from '~/context/LanguageContext';
import { authApi } from '~/api/authApi';
import { parseError } from '~/utils/errorHandler';

type PasswordStep = 'request' | 'token' | 'reset' | 'done';

export default function ChangePassword() {
    const router = useRouter();
    const { user } = useAuth();
    const { t, isRTL } = useLanguage();
    const { showError, showSuccess, showFeedback } = useFeedback();

    const [step, setStep] = useState<PasswordStep>('request');
    const [loading, setLoading] = useState(false);
    const [token, setToken] = useState('');
    const [password, setPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');

    const handleSendResetEmail = useCallback(async () => {
        if (!user?.email) {
            showError(t('common.error'), t('security.no_email_error'));
            return;
        }

        setLoading(true);
        try {
            await authApi.forgotPassword(user.email);
            showSuccess(t('security.email_sent_title'), t('security.email_sent_desc'));
            setStep('token');
        } catch (err: unknown) {
            showError(t('common.error'), parseError(err, t('security.send_failed')));
        } finally {
            setLoading(false);
        }
    }, [user?.email, showError, showSuccess, t]);

    const handleVerifyToken = useCallback(async () => {
        const trimmed = token.trim();
        if (!trimmed) {
            showFeedback({ title: t('common.error'), message: t('auth.enter_reset_token'), type: 'warning' });
            return;
        }
        if (!user?.email) {
            showError(t('common.error'), t('security.no_email_error'));
            return;
        }

        setLoading(true);
        try {
            await authApi.verifyOtp(user.email, trimmed);
            setStep('reset');
        } catch (err: unknown) {
            showError(t('common.error'), parseError(err, t('auth.invalid_expired_token')));
        } finally {
            setLoading(false);
        }
    }, [token, user?.email, showError, showFeedback, t]);

    const handleResetPassword = useCallback(async () => {
        if (!password || !confirmPassword) {
            showFeedback({ title: t('common.error'), message: t('auth.fill_all_fields'), type: 'warning' });
            return;
        }
        if (password !== confirmPassword) {
            showFeedback({ title: t('common.error'), message: t('auth.passwords_no_match'), type: 'warning' });
            return;
        }
        if (password.length < 6) {
            showFeedback({ title: t('common.error'), message: t('auth.password_min_length'), type: 'warning' });
            return;
        }

        setLoading(true);
        try {
            await authApi.resetPassword({ token: token.trim(), password });
            setPassword('');
            setConfirmPassword('');
            setStep('done');
            showSuccess(t('auth.password_reset_title'), t('auth.password_reset_success'));
        } catch (err: unknown) {
            showError(t('common.error'), parseError(err, t('auth.invalid_expired_token')));
        } finally {
            setLoading(false);
        }
    }, [password, confirmPassword, token, showError, showSuccess, showFeedback, t]);

    const handleBack = useCallback(() => {
        if (step === 'token') {
            setStep('request');
            return;
        }
        if (step === 'reset') {
            setStep('token');
            return;
        }
        router.back();
    }, [step, router]);

    return (
        <SafeAreaView style={styles.container} edges={['top']}>
            <View style={styles.header}>
                <TouchableOpacity
                    onPress={handleBack}
                    style={styles.backBtnAction}
                    activeOpacity={0.7}
                >
                    <View style={styles.backBtnIconBox}>
                        <ArrowLeft size={24} color={theme.colors.text} />
                    </View>
                </TouchableOpacity>
                <Text style={styles.titleText}>{t('security.title')}</Text>
                <View style={{ width: 40 }} />
            </View>
            <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
                <View style={styles.iconHeader}>
                    <View style={styles.iconCircle}>
                        {step === 'done' ? (
                            <CheckCircle2 size={32} color={theme.colors.primary} />
                        ) : (
                            <ShieldCheck size={32} color={theme.colors.primary} />
                        )}
                    </View>
                    <Text style={[styles.infoTitle, isRTL && styles.rtlText]}>
                        {t('security.change_password')}
                    </Text>
                    <Text style={[styles.infoSubtitle, isRTL && styles.rtlText]}>
                        {step === 'done' ? t('auth.password_reset_success') : t('security.change_password_desc')}
                    </Text>
                </View>

                {user?.email && (
                    <View style={styles.emailBox}>
                        <Mail size={18} color={theme.colors.textSecondary} />
                        <Text style={styles.emailText}>{user.email}</Text>
                    </View>
                )}

                {step === 'request' && (
                    <BaseButton
                        title={loading ? t('security.sending') : t('security.send_reset_link')}
                        onPress={handleSendResetEmail}
                        style={[styles.btn, loading && styles.btnDisabled]}
                        disabled={loading}
                    />
                )}

                {step === 'token' && (
                    <View style={styles.formBox}>
                        <Text style={[styles.formTitle, isRTL && styles.rtlText]}>
                            {t('auth.verify_token_title')}
                        </Text>
                        <Text style={[styles.formDesc, isRTL && styles.rtlText]}>
                            {t('auth.verify_token_desc', { email: user?.email ?? '' })}
                        </Text>
                        <BaseInput
                            label={t('auth.reset_token_label')}
                            placeholder={t('auth.reset_token_placeholder')}
                            icon={ShieldCheck}
                            value={token}
                            onChangeText={setToken}
                            autoCapitalize="none"
                            autoCorrect={false}
                            editable={!loading}
                        />
                        <BaseButton
                            title={t('auth.verify_code_btn')}
                            onPress={handleVerifyToken}
                            loading={loading}
                            style={styles.btn}
                            disabled={loading || !token.trim()}
                        />
                        <BaseButton
                            title={t('security.send_again')}
                            onPress={handleSendResetEmail}
                            variant="ghost"
                            style={styles.secondaryBtn}
                            disabled={loading}
                        />
                    </View>
                )}

                {step === 'reset' && (
                    <View style={styles.formBox}>
                        <Text style={[styles.formTitle, isRTL && styles.rtlText]}>
                            {t('auth.new_password_title')}
                        </Text>
                        <Text style={[styles.formDesc, isRTL && styles.rtlText]}>
                            {t('auth.new_password_desc')}
                        </Text>
                        <BaseInput
                            label={t('auth.new_password_label')}
                            placeholder={t('auth.password_dots')}
                            icon={Lock}
                            value={password}
                            onChangeText={setPassword}
                            secureTextEntry
                            editable={!loading}
                        />
                        <BaseInput
                            label={t('auth.confirm_new_password_label')}
                            placeholder={t('auth.password_dots')}
                            icon={Lock}
                            value={confirmPassword}
                            onChangeText={setConfirmPassword}
                            secureTextEntry
                            editable={!loading}
                        />
                        <BaseButton
                            title={t('auth.reset_password_btn')}
                            onPress={handleResetPassword}
                            loading={loading}
                            style={styles.btn}
                            disabled={loading}
                        />
                    </View>
                )}

                {step === 'done' && (
                    <BaseButton
                        title={t('common.done')}
                        onPress={() => router.back()}
                        style={styles.btn}
                    />
                )}
            </ScrollView>
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: theme.colors.background } as ViewStyle,
    header: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: theme.spacing.lg,
        paddingVertical: theme.spacing.md,
        backgroundColor: 'white',
        borderBottomWidth: 1,
        borderBottomColor: theme.colors.border,
        elevation: 2,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.05,
        shadowRadius: 3,
    } as ViewStyle,
    backBtnAction: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        width: 40,
        height: 40,
        borderRadius: 20,
        backgroundColor: theme.colors.border + '50',
    } as ViewStyle,
    backBtnIconBox: {
        justifyContent: 'center',
        alignItems: 'center',
    } as ViewStyle,
    titleText: {
        fontSize: 18,
        fontWeight: '800',
        color: theme.colors.text,
        flex: 1,
        textAlign: 'center',
    } as TextStyle,
    rtlText: {
        textAlign: 'right',
    } as TextStyle,
    content: { padding: theme.spacing.xl } as ViewStyle,
    iconHeader: { alignItems: 'center', marginBottom: 32 } as ViewStyle,
    iconCircle: {
        width: 64,
        height: 64,
        borderRadius: 32,
        backgroundColor: '#eff6ff',
        justifyContent: 'center',
        alignItems: 'center',
        marginBottom: 16,
    } as ViewStyle,
    infoTitle: { fontSize: 22, fontWeight: '800', color: theme.colors.text } as TextStyle,
    infoSubtitle: {
        fontSize: 14,
        color: theme.colors.textSecondary,
        textAlign: 'center',
        marginTop: 8,
        lineHeight: 22,
    } as TextStyle,
    emailBox: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        backgroundColor: '#f8fafc',
        padding: 16,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: theme.colors.border,
        marginBottom: 24,
    } as ViewStyle,
    emailText: {
        fontSize: 15,
        fontWeight: '600',
        color: theme.colors.text,
    } as TextStyle,
    formBox: {
        backgroundColor: '#ffffff',
        borderRadius: 16,
        padding: 20,
        borderWidth: 1,
        borderColor: theme.colors.border,
        gap: 12,
    } as ViewStyle,
    formTitle: {
        fontSize: 18,
        fontWeight: '800',
        color: theme.colors.text,
    } as TextStyle,
    formDesc: {
        fontSize: 14,
        color: theme.colors.textSecondary,
        lineHeight: 20,
        marginBottom: 4,
    } as TextStyle,
    btn: { marginTop: 12 } as ViewStyle,
    btnDisabled: { opacity: 0.7 } as ViewStyle,
    secondaryBtn: { marginTop: 4 } as ViewStyle,
});

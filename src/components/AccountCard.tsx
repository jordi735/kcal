import styles from './AccountCard.module.css';

export function AccountCard({ email }: { email: string }) {
  return (
    <div className={styles.card}>
      <div className={`mono tiny caps ${styles.label}`}>Signed in as</div>
      <div className={`mono ${styles.email}`}>{email}</div>
    </div>
  );
}

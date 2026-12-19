import AppErrorBoundary from '@/components/AppErrorBoundary';
import ManagerAuthGate from '@/components/ManagerAuthGate';

export default function HomePage() {
  return (
    <AppErrorBoundary>
      <ManagerAuthGate />
    </AppErrorBoundary>
  );
}

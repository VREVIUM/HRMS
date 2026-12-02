import { RegistrationForm } from './RegistrationForm'

export function RegistrationPage() {
  return (
    <AuthLayout>
      <RegistrationForm />
    </AuthLayout>
  )
}

// Re-export AuthLayout for this page
import { AuthLayout } from '../../layouts/AuthLayout'
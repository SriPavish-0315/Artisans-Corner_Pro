import { loadStripe } from '@stripe/stripe-js';

const publishableKey = import.meta.env.VITE_STRIPE_PUBLISHABLE_KEY?.trim() || '';

if (!publishableKey) {
  console.error('VITE_STRIPE_PUBLISHABLE_KEY is not configured in environment variables.');
}

export const stripePromise = publishableKey ? loadStripe(publishableKey) : null;

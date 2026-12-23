import { shop } from './shop';

type Props = { cart: { id: string; quantity: number }[]; customer: string };

export function PlaceOrder({ cart, customer }: Props) {
  const placeOrder = async () => {
    const reply = await shop.checkout({ cart, customer });
    if ('accepted' in reply) location.assign(`/orders/${reply.accepted.order_id}`);
    else alert('Your payment was declined.');
  };
  return <button onClick={() => void placeOrder()}>Place order</button>;
}

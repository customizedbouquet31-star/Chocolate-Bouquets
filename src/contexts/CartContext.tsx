import { createContext, useContext, useState, useEffect } from 'react';
import type { ReactNode } from 'react';
import toast from 'react-hot-toast';
import { getCached } from '../lib/cache';
import { subscribeCatalogUpdates } from '../lib/catalog';
import type { Product } from '../types';

interface CartItem {
  product: Product;
  quantity: number;
}

interface CartContextType {
  items: CartItem[];
  addToCart: (product: Product, quantity?: number) => void;
  removeFromCart: (productId: string) => void;
  updateQuantity: (productId: string, quantity: number) => void;
  clearCart: () => void;
  totalItems: number;
  totalPrice: number;
  isCartOpen: boolean;
  setIsCartOpen: (isOpen: boolean) => void;
}

const CartContext = createContext<CartContextType | undefined>(undefined);

export function CartProvider({ children }: { children: ReactNode }) {
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [items, setItems] = useState<CartItem[]>(() => {
    try {
      const saved = localStorage.getItem('cart');
      if (saved) {
        const parsed = JSON.parse(saved);
        return Array.isArray(parsed) ? parsed : [];
      }
      return [];
    } catch (error) {
      console.error('Failed to parse cart from localStorage:', error);
      return [];
    }
  });

  useEffect(() => {
    localStorage.setItem('cart', JSON.stringify(items));
  }, [items]);

  // Keep cart item prices & names synchronized when catalog updates
  useEffect(() => {
    const syncCartWithCatalog = () => {
      const latestProducts = getCached<Product[]>('all_products');
      if (!latestProducts || latestProducts.length === 0) return;

      const byId = new Map(latestProducts.map((p) => [p.id, p]));
      setItems((prev) => {
        let changed = false;
        const next = prev.map((item) => {
          const fresh = byId.get(item.product.id);
          if (fresh && (fresh.price !== item.product.price || fresh.name !== item.product.name)) {
            changed = true;
            return { ...item, product: fresh };
          }
          return item;
        });
        return changed ? next : prev;
      });
    };

    return subscribeCatalogUpdates(syncCartWithCatalog);
  }, []);

  const addToCart = (product: Product, quantity: number = 1) => {
    const qtyToAdd = Math.max(1, quantity);
    setItems(prev => {
      const existing = prev.find(item => item.product.id === product.id);
      if (existing) {
        return prev.map(item => 
          item.product.id === product.id 
            ? { ...item, quantity: item.quantity + qtyToAdd }
            : item
        );
      }
      return [...prev, { product, quantity: qtyToAdd }];
    });
    
    toast((t) => (
      <div 
        className="flex items-center gap-3 cursor-pointer w-full" 
        onClick={() => { 
          setIsCartOpen(true); 
          toast.dismiss(t.id); 
        }}
      >
        <span className="flex-1">
          <b>{product.name}</b> {qtyToAdd > 1 ? `(x${qtyToAdd}) ` : ''}added to cart!
        </span>
        <button className="text-primary font-bold text-[11px] uppercase tracking-wider bg-lavender-50 px-3 py-1.5 rounded-full hover:bg-lavender-100 transition-colors whitespace-nowrap">
          View Cart
        </button>
      </div>
    ), { duration: 4000 });
  };

  const removeFromCart = (productId: string) => {
    setItems(prev => prev.filter(item => item.product.id !== productId));
  };

  const updateQuantity = (productId: string, quantity: number) => {
    if (quantity < 1) {
      removeFromCart(productId);
      return;
    }
    setItems(prev => prev.map(item => 
      item.product.id === productId ? { ...item, quantity } : item
    ));
  };

  const clearCart = () => setItems([]);

  const totalItems = items.reduce((sum, item) => sum + item.quantity, 0);
  const totalPrice = items.reduce((sum, item) => sum + (item.product.price * item.quantity), 0);

  return (
    <CartContext.Provider value={{ items, addToCart, removeFromCart, updateQuantity, clearCart, totalItems, totalPrice, isCartOpen, setIsCartOpen }}>
      {children}
    </CartContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useCart() {
  const context = useContext(CartContext);
  if (context === undefined) {
    throw new Error('useCart must be used within a CartProvider');
  }
  return context;
}

import { forwardRef, HTMLAttributes } from 'react';
import { cn } from '../../utils/format';

interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  variant?: 'default' | 'success' | 'warning' | 'danger' | 'info' | 'gold' | 'luxury' | 'material';
  size?: 'sm' | 'md' | 'lg';
  dot?: boolean;
  removable?: boolean;
  onRemove?: () => void;
}

export const Badge = forwardRef<HTMLSpanElement, BadgeProps>(
  ({ className, variant = 'default', size = 'md', dot = false, removable = false, onRemove, children, ...props }, ref) => {
    const variants = {
      default: 'bg-luxury-100 text-luxury-700 border border-luxury-200',
      success: 'bg-emerald-100 text-emerald-700 border border-emerald-200',
      warning: 'bg-amber-100 text-amber-700 border border-amber-200',
      danger: 'bg-red-100 text-red-700 border border-red-200',
      info: 'bg-blue-100 text-blue-700 border border-blue-200',
      gold: 'bg-gradient-to-r from-gold-100 to-amber-100 text-amber-800 border border-gold-300',
      luxury: 'bg-luxury-900 text-luxury-50 border border-luxury-800',
      material: 'bg-gradient-to-r from-luxury-100 to-luxury-200 text-luxury-800 border border-luxury-300',
    };

    const sizes = {
      sm: 'px-2 py-0.5 text-xs gap-1',
      md: 'px-2.5 py-1 text-sm gap-1.5',
      lg: 'px-3 py-1.5 text-base gap-2',
    };

    return (
      <span
        ref={ref}
        className={cn(
          'inline-flex items-center font-medium rounded-full border',
          'transition-colors duration-200',
          variants[variant],
          sizes[size],
          removable && 'pr-1 cursor-pointer',
          className
        )}
        {...props}
      >
        {dot && (
          <span className={cn('w-1.5 h-1.5 rounded-full flex-shrink-0', {
            'bg-luxury-500': variant === 'default' || variant === 'luxury' || variant === 'material',
            'bg-emerald-500': variant === 'success',
            'bg-amber-500': variant === 'warning' || variant === 'gold',
            'bg-red-500': variant === 'danger',
            'bg-blue-500': variant === 'info',
          })} />
        )}
        {children}
        {removable && (
          <button
            type="button"
            onClick={onRemove}
            className={cn(
              'ml-1.5 rounded-full p-0.5 hover:bg-black/10 transition-colors',
              'focus:outline-none focus:ring-1 focus:ring-black/20'
            )}
            aria-label="Remove"
          >
            <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        )}
      </span>
    );
  }
);

Badge.displayName = 'Badge';

export const MaterialBadge = ({ 
  material, 
  percentage, 
  size = 'md',
  showIcon = true 
}: { 
  material: string; 
  percentage?: number; 
  size?: 'sm' | 'md' | 'lg';
  showIcon?: boolean;
}) => {
  const materialLower = material.toLowerCase();
  const isPrimary = ['vicuna', 'vicuña', 'cashmere', 'alpaca', 'camel hair', 'camel_hair'].includes(materialLower);
  
  return (
    <Badge 
      variant={isPrimary ? 'material' : 'default'} 
      size={size}
      dot={showIcon}
      className="whitespace-nowrap"
    >
      {showIcon && <span className="text-xs">{getMaterialIcon(materialLower)}</span>}
      {material}
      {percentage !== undefined && <span className="font-semibold">{percentage}%</span>}
    </Badge>
  );
};

function getMaterialIcon(material: string): string {
  if (material.includes('vicuna') || material.includes('vicuña')) return '🦙';
  if (material.includes('cashmere')) return '🐐';
  if (material.includes('alpaca')) return '🦙';
  if (material.includes('camel')) return '🐫';
  if (material.includes('wool')) return '🐑';
  if (material.includes('silk')) return '🧵';
  return '🧶';
}

export const ScoreBadge = ({ 
  score, 
  label = 'Match', 
  size = 'md' 
}: { 
  score: number; 
  label?: string; 
  size?: 'sm' | 'md' | 'lg';
}) => {
  const percentage = Math.round(score * 100);
  
  let variant: BadgeProps['variant'] = 'default';
  if (score >= 0.8) variant = 'success';
  else if (score >= 0.6) variant = 'warning';
  else if (score >= 0.4) variant = 'info';
  else variant = 'danger';

  return (
    <Badge variant={variant} size={size} dot>
      {label}: {percentage}%
    </Badge>
  );
};
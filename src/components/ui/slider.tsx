import * as React from 'react'
import * as SliderPrimitive from '@radix-ui/react-slider'
import { cn } from '@/lib/utils'

const Slider = React.forwardRef<
  React.ElementRef<typeof SliderPrimitive.Root>,
  React.ComponentPropsWithoutRef<typeof SliderPrimitive.Root> & { enlarged?: boolean; hoverScale?: boolean }
>(({ className, enlarged = false, hoverScale = true, ...props }, ref) => (
  <SliderPrimitive.Root
    ref={ref}
    className={cn('relative flex w-full touch-none select-none items-center py-2', className)}
    {...props}
  >
    <SliderPrimitive.Track
      className={cn('relative w-full grow overflow-hidden rounded-full bg-white/15', enlarged ? 'h-2.5' : 'h-1')}
      style={{ transition: 'height 220ms cubic-bezier(.3,1.4,.5,1)' }}
    >
      <SliderPrimitive.Range className="absolute h-full bg-primary" />
    </SliderPrimitive.Track>
    <SliderPrimitive.Thumb
      className={cn(
        'block rounded-full border border-white/70 bg-white shadow-[0_0_0_3px_rgba(0,0,0,0.25)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-40',
        enlarged ? 'size-5' : 'size-3.5',
        hoverScale && !enlarged ? 'hover:scale-110' : '',
      )}
      style={{ transition: 'width 220ms cubic-bezier(.3,1.4,.5,1), height 220ms cubic-bezier(.3,1.4,.5,1), transform 220ms cubic-bezier(.3,1.4,.5,1)' }}
    />
  </SliderPrimitive.Root>
))
Slider.displayName = SliderPrimitive.Root.displayName

export { Slider }

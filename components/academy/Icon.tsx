import {
  Armchair, Award, Bandage, Bed, BookOpen, Brush, Bus, Car, Check, Cloud, Coffee, Crown, DoorOpen, Droplet, Droplets, Egg, Flame,
  FlameKindling, Fuel, Gem, GlassWater, Hand, HandHeart, HeartHandshake, HeartPulse, Languages, Leaf, Lock, Mountain, PackageOpen,
  RotateCcw, Salad, Sandwich, Shirt, ShieldCheck, Siren, Snowflake, Sofa, Sparkles, Target, Timer, Trophy, Utensils, Wheat, Zap,
  type LucideIcon,
} from "lucide-react";

const MAP: Record<string, LucideIcon> = {
  armchair: Armchair, award: Award, bandage: Bandage, bed: Bed, "book-open": BookOpen, brush: Brush, bus: Bus, car: Car, check: Check,
  cloud: Cloud, coffee: Coffee, crown: Crown, "door-open": DoorOpen, droplet: Droplet, droplets: Droplets, egg: Egg, flame: Flame,
  "flame-kindling": FlameKindling, fuel: Fuel, gem: Gem, "glass-water": GlassWater, hand: Hand, "hand-heart": HandHeart,
  "heart-handshake": HeartHandshake, "heart-pulse": HeartPulse, languages: Languages, leaf: Leaf, lock: Lock, mountain: Mountain,
  "package-open": PackageOpen, "rotate-ccw": RotateCcw, salad: Salad, sandwich: Sandwich, shirt: Shirt, "shield-check": ShieldCheck,
  siren: Siren, snowflake: Snowflake, sofa: Sofa, sparkles: Sparkles, target: Target, timer: Timer, trophy: Trophy, utensils: Utensils,
  wheat: Wheat, zap: Zap,
};

/** Line icon by its lucide name. */
export function AcIcon({ name, size, strokeWidth = 2 }: { name: string; size?: number; strokeWidth?: number }) {
  const I = MAP[name] ?? Sparkles;
  return <I aria-hidden size={size} strokeWidth={strokeWidth} />;
}

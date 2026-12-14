import { addDays, toLocalDateString } from '../dates';
import { computeMacros } from '../macros';
import type { EntryGroupRef, EntryWithMacros, Macros, Product, SettingsSnapshot, WeightEntry } from '../types';

// Each visit starts with its own copy of the fictional foods from the landing page.
export function createDemoSeed(today: Date) {
  const date = (offset: number) => toLocalDateString(addDays(today, offset));
  const products: Product[] = [];
  const entries: EntryWithMacros[] = [];

  function food(
    name: string, per100: Macros,
    options: Partial<Pick<Product, 'unit' | 'brand' | 'high_quality_protein' | 'is_temp'>> = {},
  ): Product {
    const product: Product = {
      id: products.length + 1, name, per100, brand: null, barcode: null,
      unit: 'g', high_quality_protein: false, is_temp: false, ...options,
    };
    products.push(product);
    return product;
  }

  const oats = food('Overnight oats', { kcal: 140, protein: 7, carbs: 19, fat: 4 });
  const latte = food('Oat latte', { kcal: 56, protein: 1, carbs: 7.5, fat: 2.4 }, { unit: 'ml' });
  const salmon = food('Salmon bowl', { kcal: 155, protein: 9.55, carbs: 18, fat: 5.075 }, {
    is_temp: true, high_quality_protein: true,
  });
  const berries = food('Blueberries', { kcal: 57, protein: 0.5, carbs: 14.5, fat: 0 });
  const yogurt = food('Greek yogurt', { kcal: 73, protein: 10, carbs: 3.8, fat: 2 }, { high_quality_protein: true });
  const curry = food('Chicken curry & rice', { kcal: 140, protein: 10, carbs: 16, fat: 4 }, { high_quality_protein: true });
  const wrap = food('Chicken wrap', { kcal: 188, protein: 12, carbs: 17, fat: 8 }, { high_quality_protein: true });
  const pizza = food('Margherita pizza', { kcal: 250, protein: 10, carbs: 30, fat: 10 });
  const banana = food('Banana', { kcal: 102, protein: 1, carbs: 24, fat: 0.4 });
  const milk = food('Milk', { kcal: 50, protein: 3.4, carbs: 4.8, fat: 2 }, { unit: 'ml', high_quality_protein: true });
  const whey = food('Whey protein', { kcal: 407, protein: 76, carbs: 9, fat: 6.4 }, { high_quality_protein: true });
  food('Tomato & basil sauce', { kcal: 65, protein: 2, carbs: 7.5, fat: 3 }, { brand: 'Orlino' });
  food('Sourdough bread', { kcal: 245, protein: 9, carbs: 48, fat: 2 });
  food('Peanut butter', { kcal: 600, protein: 25, carbs: 12, fat: 50 });

  function log(offset: number, local_time: string, product: Product, amount: number, group: EntryGroupRef | null = null) {
    entries.push({
      id: entries.length + 1, product, amount, local_date: date(offset), local_time,
      macros: computeMacros(product, amount), tagged: offset < 0, group,
    });
  }

  log(-3, '08:15', oats, 250);
  log(-3, '08:30', latte, 250);
  log(-3, '12:30', curry, 420);
  log(-3, '16:00', yogurt, 200);
  log(-3, '18:45', pizza, 340);

  log(-2, '08:00', oats, 280);
  log(-2, '08:00', berries, 120);
  log(-2, '12:30', curry, 385);
  log(-2, '18:20', wrap, 300);
  log(-2, '20:15', milk, 250);
  log(-2, '20:15', whey, 40);
  log(-2, '20:15', banana, 110);

  log(-1, '08:20', oats, 230);
  log(-1, '09:00', latte, 300);
  log(-1, '12:30', curry, 405);
  log(-1, '15:30', banana, 120);
  log(-1, '19:00', wrap, 350);
  log(-1, '20:00', yogurt, 100);

  // Start with the Breakfast group from the Group foods clip.
  const breakfast = { id: 1, name: 'Breakfast' };
  log(0, '08:15', oats, 250, breakfast);
  log(0, '08:30', latte, 250, breakfast);
  log(0, '12:30', salmon, 400);
  log(0, '15:40', berries, 100);

  const goals = { kcal: 2100, protein: 130, carbs: 242, fat: 68 };
  const settings: SettingsSnapshot = {
    ...goals, goal_history: [{ effective_date: date(-56), goals }], mcp_notice_version: null,
  };
  const weights: WeightEntry[] = [73.4, 73.5, 73.7, 73.6, 73.8, 73.9, 74.0, 74.2]
    .map((weight_kg, index, list) => ({
      id: index + 1, local_date: date(-1 - (list.length - 1 - index) * 7),
      weight_kg, note: null, peed: false, pooped: false,
    }));

  const lastGroupId = Math.max(0, ...entries.map(entry => entry.group?.id ?? 0));
  return { products, entries, settings, weights, lastGroupId };
}

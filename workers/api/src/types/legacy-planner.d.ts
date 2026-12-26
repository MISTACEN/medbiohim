declare module "*/lib/legacy-ports/planner.js" {
  export function startSupabasePreparation(...args: any[]): Promise<any>;
  export function getSupabasePreparation(...args: any[]): Promise<any>;
  export function saveSupabasePreparation(...args: any[]): Promise<any>;
  export function finishSupabasePreparation(...args: any[]): Promise<any>;
  export function retrySupabasePreparationGrading(...args: any[]): Promise<any>;
  export function reviewSupabasePreparation(...args: any[]): Promise<any>;
}

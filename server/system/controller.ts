import type { Response } from "express";
import type { AuthenticatedRequest } from "../middleware/auth";
import { DiagnosisHttpError } from "../diagnosis/validators";
import { getSystemArchitectureStatus } from "./service";

export async function getSystemStatusController(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const supabase = req.supabaseUserClient;
    if (!supabase) {
      throw new DiagnosisHttpError(401, "UNAUTHORIZED", "Supabase client required.");
    }
    const statusData = await getSystemArchitectureStatus(supabase);
    res.status(200).json({
      success: true,
      data: statusData,
    });
  } catch (err: any) {
    if (err instanceof DiagnosisHttpError) {
      res.status(err.statusCode).json({
        success: false,
        error: { code: err.code, message: err.message },
      });
      return;
    }
    res.status(500).json({
      success: false,
      error: { code: "INTERNAL_ERROR", message: err.message || "Failed to fetch system status." },
    });
  }
}

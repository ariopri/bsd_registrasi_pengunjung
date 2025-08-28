/* eslint-disable @typescript-eslint/no-explicit-any */
import {
  useEffect,
  useState,
  useRef,
  useCallback,
  JSXElementConstructor,
  ReactElement,
  ReactNode,
  ReactPortal,
} from "react";
import { useLocation, useNavigate } from "react-router";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { ApiGetHouse } from "@/services/house";
import { ApiGuestRegister, ApiGuestUpdate } from "@/services/visitor";

import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import {
  Popover,
  PopoverTrigger,
  PopoverContent,
} from "@/components/ui/popover";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";

import {
  Upload,
  User,
  Car,
  Camera,
  Phone,
  Mail,
  Home,
  X,
  Check,
  Calendar,
  Clock,
  Loader2,
  ChevronsUpDown,
  RefreshCcw,
} from "lucide-react";
import { useTranslation } from "react-i18next";

/* =========================
   Types
========================= */
interface FormData {
  full_name: string;
  gender: string;
  phone_number: string;
  email: null | string;
  plate_number: string;
  house_id: string;
  visit_date: string;
  visit_time: string;
  image: string;
  plate_image: string;
}
interface FormErrors {
  [key: string]: string;
}
interface HouseOption {
  id: string;
  label: string;
}

/* =========================
   Helpers: Image & Date
========================= */

// Paksa file foto jadi JPEG + resize (maks sisi 1280px), kembalikan base64 + perkiraan ukuran byte
function fileToJpegBase64(
  file: File,
  maxSide = 1280,
  quality = 0.85
): Promise<{ dataUrl: string; cleanBase64: string; approxBytes: number }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      let { width, height } = img;
      const scale = Math.min(1, maxSide / Math.max(width, height));
      width = Math.round(width * scale);
      height = Math.round(height * scale);

      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        URL.revokeObjectURL(url);
        return reject(new Error("Canvas context not available"));
      }
      ctx.drawImage(img, 0, 0, width, height);
      // JPEG terkompres → lebih ramah server (hindari HEIC/WEBP)
      const dataUrl = canvas.toDataURL("image/jpeg", quality);
      URL.revokeObjectURL(url);
      const cleanBase64 = dataUrl.replace(/^data:.+;base64,/, "");
      const approxBytes = Math.ceil((cleanBase64.length * 3) / 4);
      resolve({ dataUrl, cleanBase64, approxBytes });
    };
    img.onerror = (e) => {
      URL.revokeObjectURL(url);
      reject(e);
    };
    img.src = url;
  });
}

// Normalisasi ulang dataURL (mis. dari kamera modal) ke JPEG + resize
async function dataUrlToResizedJpeg(
  dataUrl: string,
  maxSide = 1280,
  quality = 0.85
): Promise<{ dataUrl: string; cleanBase64: string; approxBytes: number }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      let { width, height } = img;
      const scale = Math.min(1, maxSide / Math.max(width, height));
      width = Math.round(width * scale);
      height = Math.round(height * scale);

      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      if (!ctx) return reject(new Error("Canvas context not available"));
      ctx.drawImage(img, 0, 0, width, height);

      const out = canvas.toDataURL("image/jpeg", quality);
      const clean = out.replace(/^data:.+;base64,/, "");
      const approxBytes = Math.ceil((clean.length * 3) / 4);
      resolve({ dataUrl: out, cleanBase64: clean, approxBytes });
    };
    img.onerror = reject;
    img.src = dataUrl;
  });
}

// Tanggal lokal "YYYY-MM-DD" untuk min date input
function todayLocalISO(): string {
  const d = new Date();
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().split("T")[0];
}

/* =========================
   Reusable Camera Modal
========================= */
function CameraCaptureDialog({
  open,
  onOpenChange,
  onCapture,
  preferredFacingMode = "environment",
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCapture: (dataUrl: string) => void;
  preferredFacingMode?: "user" | "environment";
}) {
  const { t } = useTranslation();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [facingMode, setFacingMode] = useState<"user" | "environment">(
    preferredFacingMode
  );
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);

  const stopStream = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  }, []);

  const startStream = useCallback(async () => {
    if (!open) return;
    setError(null);
    setStarting(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: facingMode },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }
    } catch (err: any) {
      setError(
        err?.name === "NotAllowedError"
          ? t("guestForm.camera.accessDenied", {
              defaultValue:
                "Camera access was denied. Please allow camera access.",
            })
          : t("guestForm.camera.accessFailed", {
              defaultValue:
                "Failed to access camera. Check device/permissions/HTTPS.",
            })
      );
    } finally {
      setStarting(false);
    }
  }, [facingMode, open, t]);

  useEffect(() => {
    if (open) startStream();
    return () => {
      stopStream();
    };
  }, [open, facingMode, startStream, stopStream]);

  const handleCapture = () => {
    const video = videoRef.current;
    if (!video) return;

    // Ambil dimensi stream dan batasi sisi terpanjang 1280px
    let w = video.videoWidth || 1280;
    let h = video.videoHeight || 720;
    const maxSide = 1280;
    const scale = Math.min(1, maxSide / Math.max(w, h));
    w = Math.round(w * scale);
    h = Math.round(h * scale);

    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.drawImage(video, 0, 0, w, h);

    // Paksa JPEG terkompres agar payload kecil
    const dataUrl = canvas.toDataURL("image/jpeg", 0.85);
    onCapture(dataUrl);
    stopStream();
    onOpenChange(false);
  };

  const handleClose = () => {
    stopStream();
    onOpenChange(false);
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => (o ? onOpenChange(o) : handleClose())}
    >
      <DialogContent className="sm:max-w-[640px]">
        <DialogHeader>
          <DialogTitle>
            {t("guestForm.camera.title", { defaultValue: "Take a photo" })}
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-3">
          <div className="aspect-video bg-black/90 rounded-lg overflow-hidden flex items-center justify-center">
            {error ? (
              <div className="text-red-500 p-4 text-center text-sm">
                {error}
              </div>
            ) : (
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className="w-full h-full object-contain"
              />
            )}
          </div>

          <div className="flex items-center justify-between">
            <Button
              type="button"
              variant="outline"
              onClick={() =>
                setFacingMode((prev) =>
                  prev === "user" ? "environment" : "user"
                )
              }
            >
              <RefreshCcw className="w-4 h-4 mr-2" />
              {t("guestForm.camera.flip", { defaultValue: "Flip Camera" })}
            </Button>

            <div className="flex gap-2">
              <Button type="button" variant="outline" onClick={handleClose}>
                {t("guestForm.camera.cancel", { defaultValue: "Cancel" })}
              </Button>
              <Button
                type="button"
                disabled={!!error || starting}
                onClick={handleCapture}
              >
                <Camera className="w-4 h-4 mr-2" />
                {t("guestForm.camera.capture", { defaultValue: "Capture" })}
              </Button>
            </div>
          </div>
        </div>

        <DialogFooter />
      </DialogContent>
    </Dialog>
  );
}

/* =========================
   Main Form
========================= */
function GuestRegistrationForm() {
  const { t } = useTranslation();
  const tt = useCallback(
    (k: string, d: string) => t(k, { defaultValue: d }),
    [t]
  );

  const location = useLocation();
  const { resident } = (location.state || {}) as { resident?: any };
  const navigate = useNavigate();

  const [loading, setLoading] = useState(false);
  const [guestImage, setGuestImage] = useState<string>("");
  const [plateImage, setPlateImage] = useState<string>("");
  const [guestImagePreview, setGuestImagePreview] = useState<string>("");
  const [plateImagePreview, setPlateImagePreview] = useState<string>("");

  const [formData, setFormData] = useState<FormData>({
    full_name: "",
    gender: "",
    phone_number: "",
    email: null,
    plate_number: "",
    house_id: "",
    visit_date: "",
    visit_time: "",
    image: "",
    plate_image: "",
  });
  const [errors, setErrors] = useState<FormErrors>({});
  const [houseList, setHouseList] = useState<HouseOption[]>([]);
  const [houseListLoading, setHouseListLoading] = useState<boolean>(false);
  const [open, setOpen] = useState(false);
  const selected = houseList.find((h: any) => h.id === formData.house_id);

  // which capture modal is open
  const [cameraOpenFor, setCameraOpenFor] = useState<null | "guest" | "plate">(
    null
  );

  // hidden file inputs
  const guestFileRef = useRef<HTMLInputElement>(null);
  const plateFileRef = useRef<HTMLInputElement>(null);

  /* ====== device-mode helpers (native capture vs modal) ====== */
  const isMobileLike = () => {
    if (typeof window === "undefined") return false;
    const coarse = window.matchMedia?.("(pointer: coarse)")?.matches ?? false;
    const small = window.innerWidth <= 900;
    const ua = navigator.userAgent || "";
    const isiOS = /iPad|iPhone|iPod/.test(ua);
    const isAndroid = /Android/.test(ua);
    return coarse || small || isiOS || isAndroid;
  };

  const triggerNativeCapture = (type: "guest" | "plate") => {
    const input =
      type === "guest" ? guestFileRef.current : plateFileRef.current;
    if (!input) return;
    // PENTING: set via ATTRIBUTE agar Chrome mobile & Safari patuh
    input.setAttribute("accept", "image/*");
    input.setAttribute("capture", type === "guest" ? "user" : "environment");
    input.click();
  };

  const openCamera = (type: "guest" | "plate") => {
    if (isMobileLike()) {
      triggerNativeCapture(type); // langsung kamera native di HP/tablet
    } else {
      setCameraOpenFor(type); // desktop → modal kamera
    }
  };

  /* ====================== Validation ========================= */
  const validateForm = (): boolean => {
    const newErrors: FormErrors = {};

    if (!formData.full_name.trim()) {
      newErrors.full_name = tt(
        "guestForm.errors.full_name.required",
        "Full name is required"
      );
    } else if (formData.full_name.length < 2) {
      newErrors.full_name = tt(
        "guestForm.errors.full_name.min",
        "Name must be at least 2 characters"
      );
    } else if (formData.full_name.length > 35) {
      newErrors.full_name = tt(
        "guestForm.errors.full_name.max",
        "Name cannot exceed 35 characters"
      );
    }

    if (!formData.gender)
      newErrors.gender = tt("guestForm.errors.gender", "Please select gender");

    if (!formData.phone_number.trim()) {
      newErrors.phone_number = tt(
        "guestForm.errors.phone_number.required",
        "Phone number is required"
      );
    } else if (!/^[0-9]+$/.test(formData.phone_number)) {
      newErrors.phone_number = tt(
        "guestForm.errors.phone_number.numeric",
        "Only numbers are allowed"
      );
    } else if (formData.phone_number.length < 10) {
      newErrors.phone_number = tt(
        "guestForm.errors.phone_number.min",
        "Phone number must be at least 10 digits"
      );
    } else if (formData.phone_number.length > 15) {
      newErrors.phone_number = tt(
        "guestForm.errors.phone_number.max",
        "Phone number cannot exceed 15 digits"
      );
    }

    if (formData.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email)) {
      newErrors.email = tt(
        "guestForm.errors.email",
        "Please enter a valid email"
      );
    }

    if (!formData.plate_number.trim()) {
      newErrors.plate_number = tt(
        "guestForm.errors.plate_number.required",
        "Plate number is required"
      );
    } else if (formData.plate_number.length > 10) {
      newErrors.plate_number = tt(
        "guestForm.errors.plate_number.max",
        "Plate number cannot exceed 10 characters"
      );
    }

    if (!formData.house_id)
      newErrors.house_id = tt(
        "guestForm.errors.house_id",
        "Please select house number"
      );
    if (!formData.visit_date)
      newErrors.visit_date = tt(
        "guestForm.errors.visit_date",
        "Visit date is required"
      );
    if (!formData.visit_time)
      newErrors.visit_time = tt(
        "guestForm.errors.visit_time",
        "Visit time is required"
      );

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleInputChange = (field: keyof FormData, value: string) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
    if (errors[field]) setErrors((prev) => ({ ...prev, [field]: "" }));
  };

  /* ====================== File Upload ========================= */
  const handleFileUpload = async (file: File, type: "guest" | "plate") => {
    const isImage = file.type.startsWith("image/");
    if (!isImage) {
      toast.error(tt("guestForm.toasts.invalidImage", "Invalid Image File"), {
        description: tt(
          "guestForm.toasts.selectImage",
          "Please select an image file (e.g., JPEG, PNG, etc.)"
        ),
        duration: 3000,
      });
      return false;
    }

    try {
      // Normalisasi ke JPEG + resize (hindari HEIC/WEBP jumbo)
      let { dataUrl, cleanBase64, approxBytes } = await fileToJpegBase64(
        file,
        1280,
        0.85
      );

      // Jika masih >5MB, coba turunkan kualitas sekali lagi
      if (approxBytes > 5 * 1024 * 1024) {
        ({ dataUrl, cleanBase64, approxBytes } = await fileToJpegBase64(
          file,
          1280,
          0.7
        ));
      }
      if (approxBytes > 5 * 1024 * 1024) {
        toast.error(
          tt("guestForm.toasts.sizeExceeded", "Image size exceeds 5MB"),
          {
            description: tt(
              "guestForm.toasts.selectSmaller",
              "Please select an image file less than 5MB"
            ),
            duration: 3000,
          }
        );
        return false;
      }

      if (type === "guest") {
        setGuestImage(cleanBase64);
        setGuestImagePreview(dataUrl);
      } else {
        setPlateImage(cleanBase64);
        setPlateImagePreview(dataUrl);
      }
      return true;
    } catch {
      toast.error(
        tt("guestForm.toasts.uploadFailed", "Failed to upload image"),
        {
          duration: 3000,
        }
      );
      return false;
    }
  };

  // Terima hasil kamera (dataURL), normalisasi → JPEG + resize
  const handleCameraCaptured = async (
    type: "guest" | "plate",
    dataUrl: string
  ) => {
    try {
      const {
        dataUrl: out,
        cleanBase64,
        approxBytes,
      } = await dataUrlToResizedJpeg(dataUrl, 1280, 0.85);

      if (approxBytes > 5 * 1024 * 1024) {
        const retry = await dataUrlToResizedJpeg(dataUrl, 1280, 0.7);
        if (retry.approxBytes > 5 * 1024 * 1024) {
          toast.error(
            tt("guestForm.toasts.sizeExceeded", "Image size exceeds 5MB"),
            {
              description: tt(
                "guestForm.toasts.selectSmaller",
                "Please select an image file less than 5MB"
              ),
              duration: 3000,
            }
          );
          return;
        }
        if (type === "guest") {
          setGuestImage(retry.cleanBase64);
          setGuestImagePreview(retry.dataUrl);
        } else {
          setPlateImage(retry.cleanBase64);
          setPlateImagePreview(retry.dataUrl);
        }
        return;
      }

      if (type === "guest") {
        setGuestImage(cleanBase64);
        setGuestImagePreview(out);
      } else {
        setPlateImage(cleanBase64);
        setPlateImagePreview(out);
      }
    } catch {
      toast.error(
        tt("guestForm.toasts.uploadFailed", "Failed to upload image"),
        { duration: 3000 }
      );
    }
  };

  /* ====================== Submit / Reset ========================= */
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!validateForm()) {
      toast.error(
        tt(
          "guestForm.toasts.fillRequired",
          "Please fill in all required fields"
        ),
        { duration: 3000 }
      );
      return;
    }
    if (!guestImage || !plateImage) {
      toast.error(
        tt(
          "guestForm.toasts.uploadBoth",
          "Please upload both guest and plate images"
        ),
        { duration: 3000 }
      );
      return;
    }

    const { visit_date, visit_time, ...rest } = formData;
    const submitData = {
      ...rest,
      birth_date: null,
      image: guestImage,
      plate_image: plateImage,
      expired_at: `${visit_date} ${visit_time}:00`,
    };

    try {
      setLoading(true);
      let data: {
        status: number;
        message:
          | string
          | number
          | bigint
          | boolean
          | (() => React.ReactNode)
          | ReactElement<unknown, string | JSXElementConstructor<any>>
          | Iterable<ReactNode>
          | ReactPortal
          | Promise<
              | string
              | number
              | bigint
              | boolean
              | ReactPortal
              | ReactElement<unknown, string | JSXElementConstructor<any>>
              | Iterable<ReactNode>
            >;
      };
      if (resident?.id) {
        const res = await ApiGuestUpdate(resident.id, submitData);
        data = res.data;
      } else {
        const res = await ApiGuestRegister(submitData);
        data = res.data;
      }

      if ([200, 201].includes(data.status)) {
        toast.success(data.message as string, { duration: 3000 });
        toast.success(
          resident?.id
            ? tt("guestForm.toasts.updSuccess", "Guest updated successfully")
            : tt(
                "guestForm.toasts.regSuccess",
                "Guest registered successfully"
              ),
          { duration: 3000 }
        );

        setFormData({
          full_name: "",
          gender: "",
          phone_number: "",
          email: null,
          plate_number: "",
          house_id: "",
          visit_date: "",
          visit_time: "",
          image: "",
          plate_image: "",
        });
        setGuestImage("");
        setPlateImage("");
        setGuestImagePreview("");
        setPlateImagePreview("");
        setErrors({});
        navigate("/", { replace: true });
      }
    } catch (err: any) {
      const serverMsg =
        err?.response?.data?.message ||
        err?.response?.data?.error ||
        err?.message;

      // Debug ukuran payload & status di console (berguna buat mobile)
      try {
        const guestBytes = Math.ceil((guestImage.length * 3) / 4);
        const plateBytes = Math.ceil((plateImage.length * 3) / 4);
        console.log("Submit error debug:", {
          status: err?.response?.status,
          serverMsg,
          guestKB: Math.round(guestBytes / 1024),
          plateKB: Math.round(plateBytes / 1024),
        });
      } catch {
        /* empty */
      }

      toast.error(
        (typeof serverMsg === "string" && serverMsg) ||
          tt("guestForm.toasts.regFailed", "Failed to register guest"),
        { duration: 4000 }
      );
    } finally {
      setLoading(false);
    }
  };

  const handleReset = () => {
    setFormData({
      full_name: "",
      gender: "",
      phone_number: "",
      email: null,
      plate_number: "",
      house_id: "",
      visit_date: "",
      visit_time: "",
      image: "",
      plate_image: "",
    });
    setGuestImage("");
    setPlateImage("");
    setGuestImagePreview("");
    setPlateImagePreview("");
    setErrors({});
  };

  /* ====================== Fetch Houses ========================= */
  const handleGetHouseList = async () => {
    try {
      setHouseListLoading(true);
      const res = await ApiGetHouse({ isNotPaginate: true });
      if (res?.status == 200) {
        type House = {
          id: string;
          house_number: string;
          detail_address: string | null;
        };
        type Block = { houses: House[] };
        type Cluster = { blocks: Block[] };
        type RecordType = { clusters: Cluster[] };
        const options = res.data.records.flatMap((record: RecordType) =>
          record.clusters.flatMap((cluster: Cluster) =>
            cluster.blocks.flatMap((block: Block) =>
              block.houses.map((house: House) => ({
                id: house.id,
                label: `${house.house_number} - ${house.detail_address}`,
              }))
            )
          )
        );
        setHouseList(options);
      }
      setHouseListLoading(false);
    } catch (error) {
      console.log(error);
      setHouseListLoading(false);
    }
  };

  useEffect(() => {
    handleGetHouseList();
  }, []);

  useEffect(() => {
    if (resident) {
      let visit_date = "";
      let visit_time = "";
      const expiredAt = resident?.resident_houses?.[0]?.expired_at;
      if (expiredAt) {
        const [date, time] = expiredAt.split(" ");
        visit_date = date;
        visit_time = time ? time.slice(0, 5) : "";
      }

      setFormData((prev) => ({
        ...prev,
        full_name: resident.full_name || "",
        email: resident.email || null,
        phone_number: resident.phone_number || "",
        gender: resident.gender || "",
        house_id: resident.resident_houses?.[0]?.house?.id || "",
        visit_date,
        visit_time,
        image: resident?.image_base64 || "",
        plate_image:
          resident.resident_houses?.[0]?.guest_vehicles?.[0]
            ?.plate_image_base64 || "",
        plate_number:
          resident.resident_houses?.[0]?.guest_vehicles?.[0]?.plate_number ||
          "",
      }));

      if (resident?.image_base64) {
        setGuestImagePreview(`data:image/jpeg;base64,${resident.image_base64}`);
        setGuestImage(resident.image_base64);
      }
      const plateBase64 =
        resident.resident_houses?.[0]?.guest_vehicles?.[0]?.plate_image_base64;
      if (plateBase64) {
        setPlateImagePreview(`data:image/jpeg;base64,${plateBase64}`);
        setPlateImage(plateBase64);
      }
    }
  }, [resident]);

  useEffect(() => {
    if (resident?.house_id && houseList.length > 0) {
      const found = houseList.find((h) => h.id === resident.house_id);
      if (found) {
        setFormData((prev) => ({ ...prev, house_id: resident.house_id }));
      }
    }
  }, [resident, houseList]);

  const minDate = todayLocalISO();

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-slate-100 p-4 md:p-6">
      <div className="mx-auto max-w-4xl">
        <Card className="shadow-xl border-0 bg-white/80 backdrop-blur-sm">
          <CardHeader className="text-center space-y-2 pb-8">
            <div className="mx-auto w-16 h-16 bg-gradient-to-r from-blue-500 to-purple-600 rounded-full flex items-center justify-center mb-4">
              <User className="w-8 h-8 text-white" />
            </div>
            <CardTitle className="text-3xl font-bold bg-gradient-to-r from-blue-600 to-purple-600 bg-clip-text text-transparent">
              {tt("guestForm.title", "Guest Registration")}
            </CardTitle>
            <CardDescription className="text-lg text-muted-foreground">
              {tt(
                "guestForm.subtitle",
                "Please fill out all required information below"
              )}
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-8">
            <form onSubmit={handleSubmit} className="space-y-8">
              {/* Personal Info */}
              <div className="space-y-6">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 bg-blue-100 rounded-lg flex items-center justify-center">
                    <User className="w-5 h-5 text-blue-600" />
                  </div>
                  <div>
                    <h3 className="text-xl font-semibold text-gray-900">
                      {tt(
                        "guestForm.sections.personal.title",
                        "Personal Information"
                      )}
                    </h3>
                    <p className="text-sm text-muted-foreground">
                      {tt(
                        "guestForm.sections.personal.desc",
                        "Basic details about the guest"
                      )}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div className="space-y-2">
                    <Label htmlFor="full_name" className="text-sm font-medium">
                      {tt("guestForm.fields.full_name", "Full Name")}{" "}
                      <span className="text-red-500">*</span>
                    </Label>
                    <Input
                      id="full_name"
                      placeholder={tt(
                        "guestForm.placeholders.full_name",
                        "Enter full name"
                      )}
                      value={formData.full_name}
                      autoComplete="off"
                      onChange={(e) =>
                        handleInputChange("full_name", e.target.value)
                      }
                      className={cn(
                        "h-11",
                        errors.full_name &&
                          "border-red-500 focus-visible:ring-red-500"
                      )}
                    />
                    {errors.full_name && (
                      <p className="text-sm text-red-500 flex items-center gap-1">
                        <X className="w-3 h-3" /> {errors.full_name}
                      </p>
                    )}
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="gender" className="text-sm font-medium">
                      {tt("guestForm.fields.gender", "Gender")}{" "}
                      <span className="text-red-500">*</span>
                    </Label>
                    <div className="relative">
                      <select
                        value={formData.gender || resident?.gender || ""}
                        onChange={(e) =>
                          handleInputChange("gender", e.target.value)
                        }
                        className={cn(
                          "h-11 w-full rounded-md border bg-background px-3 py-2 text-sm",
                          errors.gender && "border-red-500 focus:ring-red-500"
                        )}
                      >
                        <option value="" disabled>
                          {tt("guestForm.fields.gender", "Gender")}
                        </option>
                        <option value="m">
                          {tt("guestForm.gender.male", "Male")}
                        </option>
                        <option value="f">
                          {tt("guestForm.gender.female", "Female")}
                        </option>
                      </select>
                    </div>
                    {errors.gender && (
                      <p className="text-sm text-red-500 flex items-center gap-1">
                        <X className="w-3 h-3" /> {errors.gender}
                      </p>
                    )}
                  </div>

                  <div className="space-y-2">
                    <Label
                      htmlFor="phone_number"
                      className="text-sm font-medium"
                    >
                      {tt("guestForm.fields.phone_number", "Phone Number")}{" "}
                      <span className="text-red-500">*</span>
                    </Label>
                    <div className="relative">
                      <Phone className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                      <Input
                        id="phone_number"
                        placeholder={tt(
                          "guestForm.placeholders.phone",
                          "e.g. 08123456789"
                        )}
                        value={formData.phone_number}
                        autoComplete="off"
                        onChange={(e) => {
                          const value = e.target.value.replace(/\D/g, "");
                          handleInputChange("phone_number", value);
                        }}
                        className={cn(
                          "h-11 pl-10",
                          errors.phone_number &&
                            "border-red-500 focus-visible:ring-red-500"
                        )}
                      />
                    </div>
                    {errors.phone_number && (
                      <p className="text-sm text-red-500 flex items-center gap-1">
                        <X className="w-3 h-3" /> {errors.phone_number}
                      </p>
                    )}
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="email" className="text-sm font-medium">
                      {tt("guestForm.fields.email", "Email")}{" "}
                      <span className="text-muted-foreground">
                        {tt("guestForm.fields.emailOptional", "(Optional)")}
                      </span>
                    </Label>
                    <div className="relative">
                      <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                      <Input
                        id="email"
                        type="email"
                        placeholder={tt(
                          "guestForm.placeholders.email",
                          "email@example.com"
                        )}
                        value={formData.email ?? ""}
                        autoComplete="off"
                        onChange={(e) =>
                          handleInputChange("email", e.target.value)
                        }
                        className={cn(
                          "h-11 pl-10",
                          errors.email &&
                            "border-red-500 focus-visible:ring-red-500"
                        )}
                      />
                    </div>
                    {errors.email && (
                      <p className="text-sm text-red-500 flex items-center gap-1">
                        <X className="w-3 h-3" /> {errors.email}
                      </p>
                    )}
                  </div>
                </div>
              </div>

              <Separator className="my-8" />

              {/* Vehicle & Location */}
              <div className="space-y-6">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 bg-green-100 rounded-lg flex items-center justify-center">
                    <Car className="w-5 h-5 text-green-600" />
                  </div>
                  <div>
                    <h3 className="text-xl font-semibold text-gray-900">
                      {tt(
                        "guestForm.sections.vehicle.title",
                        "Vehicle & Location"
                      )}
                    </h3>
                    <p className="text-sm text-muted-foreground">
                      {tt(
                        "guestForm.sections.vehicle.desc",
                        "Vehicle and destination details"
                      )}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div className="space-y-2">
                    <Label
                      htmlFor="plate_number"
                      className="text-sm font-medium"
                    >
                      {tt("guestForm.fields.plate_number", "Plate Number")}{" "}
                      <span className="text-red-500">*</span>
                    </Label>
                    <Input
                      id="plate_number"
                      placeholder={tt(
                        "guestForm.placeholders.plate",
                        "e.g. B1234XYZ"
                      )}
                      value={formData.plate_number}
                      autoComplete="off"
                      onChange={(e) => {
                        const value = e.target.value
                          .replace(/[^a-zA-Z0-9]/g, "")
                          .toUpperCase();
                        handleInputChange("plate_number", value);
                      }}
                      className={cn(
                        "h-11 font-mono tracking-wider",
                        errors.plate_number &&
                          "border-red-500 focus-visible:ring-red-500"
                      )}
                    />
                    {errors.plate_number && (
                      <p className="text-sm text-red-500 flex items-center gap-1">
                        <X className="w-3 h-3" /> {errors.plate_number}
                      </p>
                    )}
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="house_id" className="text-sm font-medium">
                      {tt("guestForm.fields.house_id", "House Number")}{" "}
                      <span className="text-red-500">*</span>
                    </Label>
                    <Popover open={open} onOpenChange={setOpen}>
                      <PopoverTrigger asChild>
                        <Button
                          variant="outline"
                          role="combobox"
                          aria-expanded={open}
                          disabled={houseListLoading}
                          className={cn(
                            "w-full justify-between h-11",
                            errors.house_id &&
                              "border-red-500 focus:ring-red-500"
                          )}
                        >
                          {houseListLoading ? (
                            <span className="flex items-center gap-2 text-muted-foreground">
                              <Loader2 className="h-4 w-4 animate-spin" />{" "}
                              {tt(
                                "guestForm.loading.houses",
                                "Loading houses..."
                              )}
                            </span>
                          ) : selected ? (
                            <span className="font-normal">
                              {selected.label}
                            </span>
                          ) : (
                            <span className="font-normal">
                              {tt(
                                "guestForm.fields.selectHouse",
                                "Select house number"
                              )}
                            </span>
                          )}
                          <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                        </Button>
                      </PopoverTrigger>

                      <PopoverContent className="w-full p-0">
                        <Command>
                          <CommandInput
                            placeholder={tt(
                              "guestForm.fields.searchHouse",
                              "Search house..."
                            )}
                          />
                          <CommandList>
                            <CommandEmpty>
                              {tt("guestForm.empty.house", "No house found.")}
                            </CommandEmpty>
                            <CommandGroup>
                              {houseList.map((house: any) => (
                                <CommandItem
                                  key={house.id}
                                  value={house.label}
                                  onSelect={() => {
                                    handleInputChange("house_id", house.id);
                                    setOpen(false);
                                  }}
                                  className="font-normal aria-selected:font-normal"
                                >
                                  <div className="flex items-center gap-2">
                                    <Home className="w-4 h-4 text-muted-foreground" />
                                    <span>{house.label}</span>
                                  </div>
                                  {formData.house_id === house.id && (
                                    <Check className="ml-auto h-4 w-4 text-blue-600" />
                                  )}
                                </CommandItem>
                              ))}
                            </CommandGroup>
                          </CommandList>
                        </Command>
                      </PopoverContent>
                    </Popover>
                    {errors.house_id && (
                      <p className="text-sm text-red-500 flex items-center gap-1">
                        <X className="w-3 h-3" /> {errors.house_id}
                      </p>
                    )}
                  </div>
                </div>
              </div>

              <Separator className="my-8" />

              {/* Visit Schedule */}
              <div className="space-y-6">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 bg-orange-100 rounded-lg flex items-center justify-center">
                    <Calendar className="w-5 h-5 text-orange-600" />
                  </div>
                  <div>
                    <h3 className="text-xl font-semibold text-gray-900">
                      {tt("guestForm.sections.visit.title", "Visit Schedule")}
                    </h3>
                    <p className="text-sm text-muted-foreground">
                      {tt(
                        "guestForm.sections.visit.desc",
                        "When is the guest expected to arrive?"
                      )}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div className="space-y-2">
                    <Label htmlFor="visit_date" className="text-sm font-medium">
                      {tt("guestForm.fields.visit_date", "Expired Date")}{" "}
                      <span className="text-red-500">*</span>
                    </Label>
                    <div className="relative">
                      <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                      <Input
                        id="visit_date"
                        type="date"
                        value={formData.visit_date}
                        min={minDate}
                        onChange={(e) =>
                          handleInputChange("visit_date", e.target.value)
                        }
                        className={cn(
                          "h-11 pl-10",
                          errors.visit_date &&
                            "border-red-500 focus-visible:ring-red-500"
                        )}
                      />
                    </div>
                    {errors.visit_date && (
                      <p className="text-sm text-red-500 flex items-center gap-1">
                        <X className="w-3 h-3" /> {errors.visit_date}
                      </p>
                    )}
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="visit_time" className="text-sm font-medium">
                      {tt("guestForm.fields.visit_time", "Expired Time")}{" "}
                      <span className="text-red-500">*</span>
                    </Label>
                    <div className="relative">
                      <Clock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                      <Input
                        id="visit_time"
                        type="time"
                        value={formData.visit_time}
                        onChange={(e) =>
                          handleInputChange("visit_time", e.target.value)
                        }
                        className={cn(
                          "h-11 pl-10",
                          errors.visit_time &&
                            "border-red-500 focus-visible:ring-red-500"
                        )}
                      />
                    </div>
                    {errors.visit_time && (
                      <p className="text-sm text-red-500 flex items-center gap-1">
                        <X className="w-3 h-3" /> {errors.visit_time}
                      </p>
                    )}
                  </div>
                </div>

                {formData.visit_date && formData.visit_time && (
                  <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
                    <div className="flex items-center gap-2">
                      <Check className="w-4 h-4 text-blue-600" />
                      <span className="text-sm font-medium text-blue-800">
                        {tt("guestForm.hints.expiredVisit", "Expired Visit:")}
                      </span>
                    </div>
                    <p className="text-blue-700 mt-1">
                      {new Date(
                        `${formData.visit_date}T${formData.visit_time}`
                      ).toLocaleString("en-US", {
                        weekday: "long",
                        year: "numeric",
                        month: "long",
                        day: "numeric",
                        hour: "2-digit",
                        minute: "2-digit",
                        hour12: false,
                      })}
                    </p>
                  </div>
                )}
              </div>

              <Separator className="my-8" />

              {/* Photo Upload */}
              <div className="space-y-6">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 bg-purple-100 rounded-lg flex items-center justify-center">
                    <Camera className="w-5 h-5 text-purple-600" />
                  </div>
                  <div>
                    <h3 className="text-xl font-semibold text-gray-900">
                      {tt("guestForm.sections.photo.title", "Photo Upload")}
                    </h3>
                    <p className="text-sm text-muted-foreground">
                      {tt(
                        "guestForm.sections.photo.desc",
                        "Upload guest and vehicle photos"
                      )}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                  {/* Guest Photo */}
                  <div className="space-y-3">
                    <Label className="text-sm font-medium">
                      {tt("guestForm.upload.guestPhoto", "Guest Photo")}
                    </Label>

                    {/* hidden input */}
                    <input
                      ref={guestFileRef}
                      type="file"
                      accept="image/*"
                      capture="user"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) handleFileUpload(file, "guest");
                      }}
                    />

                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() => !guestImagePreview && openCamera("guest")}
                      onKeyDown={(e) => {
                        if (
                          !guestImagePreview &&
                          (e.key === "Enter" || e.key === " ")
                        ) {
                          openCamera("guest");
                        }
                      }}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={(e) => {
                        e.preventDefault();
                        const file = e.dataTransfer.files?.[0];
                        if (file) handleFileUpload(file, "guest");
                      }}
                      className={cn(
                        "relative border-2 border-dashed rounded-xl p-8 text-center transition-all duration-200 hover:border-blue-400 hover:bg-blue-50/50",
                        guestImagePreview
                          ? "border-green-300 bg-green-50/50"
                          : "border-gray-300 bg-gray-50/50"
                      )}
                    >
                      {guestImagePreview ? (
                        <div className="space-y-4">
                          <img
                            src={guestImagePreview || "/placeholder.svg"}
                            alt="Guest preview"
                            className="w-32 h-32 object-cover rounded-lg mx-auto border-2 border-white shadow-lg"
                          />
                          <div className="flex items-center justify-center gap-2">
                            <Check className="w-4 h-4 text-green-600" />
                            <span className="text-sm font-medium text-green-700">
                              {tt(
                                "guestForm.upload.photoUploaded",
                                "Photo uploaded"
                              )}
                            </span>
                          </div>
                          <div className="flex items-center justify-center gap-2">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={(e) => {
                                e.stopPropagation();
                                setGuestImage("");
                                setGuestImagePreview("");
                              }}
                              className="text-red-600 hover:text-red-700 hover:bg-red-50"
                            >
                              <X className="w-4 h-4 mr-1" />
                              {tt("guestForm.upload.remove", "Remove")}
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={(e) => {
                                e.stopPropagation();
                                openCamera("guest");
                              }}
                            >
                              <Camera className="w-4 h-4 mr-2" />
                              {tt("guestForm.upload.retake", "Retake (Camera)")}
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <div className="space-y-4">
                          <div className="w-16 h-16 bg-blue-100 rounded-full flex items-center justify-center mx-auto">
                            <Upload className="w-8 h-8 text-blue-600" />
                          </div>
                          <div>
                            <p className="text-lg font-medium text-gray-700">
                              {tt(
                                "guestForm.upload.dragDrop",
                                "Drag & Drop or Click to Upload"
                              )}
                            </p>
                            <p className="text-sm text-muted-foreground mt-1">
                              {tt(
                                "guestForm.hints.maxSize",
                                "Max 5MB • JPG, PNG supported"
                              )}
                            </p>
                          </div>
                          <div className="pt-2">
                            <Button
                              type="button"
                              variant="secondary"
                              onClick={(e) => {
                                e.stopPropagation();
                                openCamera("guest");
                              }}
                              className="mx-auto"
                            >
                              <Camera className="w-4 h-4 mr-2" />
                              {tt("guestForm.upload.useCamera", "Use Camera")}
                            </Button>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Plate Photo */}
                  <div className="space-y-3">
                    <Label className="text-sm font-medium">
                      {tt("guestForm.upload.platePhoto", "Vehicle Plate Photo")}
                    </Label>

                    <input
                      ref={plateFileRef}
                      type="file"
                      accept="image/*"
                      capture="environment"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) handleFileUpload(file, "plate");
                      }}
                    />

                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() => !plateImagePreview && openCamera("plate")}
                      onKeyDown={(e) => {
                        if (
                          !plateImagePreview &&
                          (e.key === "Enter" || e.key === " ")
                        ) {
                          openCamera("plate");
                        }
                      }}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={(e) => {
                        e.preventDefault();
                        const file = e.dataTransfer.files?.[0];
                        if (file) handleFileUpload(file, "plate");
                      }}
                      className={cn(
                        "relative border-2 border-dashed rounded-xl p-8 text-center transition-all duration-200 hover:border-green-400 hover:bg-green-50/50",
                        plateImagePreview
                          ? "border-green-300 bg-green-50/50"
                          : "border-gray-300 bg-gray-50/50"
                      )}
                    >
                      {plateImagePreview ? (
                        <div className="space-y-4">
                          <img
                            src={plateImagePreview || "/placeholder.svg"}
                            alt="Plate preview"
                            className="w-32 h-32 object-cover rounded-lg mx-auto border-2 border-white shadow-lg"
                          />
                          <div className="flex items-center justify-center gap-2">
                            <Check className="w-4 h-4 text-green-600" />
                            <span className="text-sm font-medium text-green-700">
                              {tt(
                                "guestForm.upload.photoUploaded",
                                "Photo uploaded"
                              )}
                            </span>
                          </div>
                          <div className="flex items-center justify-center gap-2">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={(e) => {
                                e.stopPropagation();
                                setPlateImage("");
                                setPlateImagePreview("");
                              }}
                              className="text-red-600 hover:text-red-700 hover:bg-red-50"
                            >
                              <X className="w-4 h-4 mr-1" />
                              {tt("guestForm.upload.remove", "Remove")}
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={(e) => {
                                e.stopPropagation();
                                openCamera("plate");
                              }}
                            >
                              <Camera className="w-4 h-4 mr-2" />
                              {tt("guestForm.upload.retake", "Retake (Camera)")}
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <div className="space-y-4">
                          <div className="w-16 h-16 bg-green-100 rounded-full flex items-center justify-center mx-auto">
                            <Upload className="w-8 h-8 text-green-600" />
                          </div>
                          <div>
                            <p className="text-lg font-medium text-gray-700">
                              {tt(
                                "guestForm.upload.dragDrop",
                                "Drag & Drop or Click to Upload"
                              )}
                            </p>
                            <p className="text-sm text-muted-foreground mt-1">
                              {tt(
                                "guestForm.hints.maxSize",
                                "Max 5MB • JPG, PNG supported"
                              )}
                            </p>
                          </div>
                          <div className="pt-2">
                            <Button
                              type="button"
                              variant="secondary"
                              onClick={(e) => {
                                e.stopPropagation();
                                openCamera("plate");
                              }}
                              className="mx-auto"
                            >
                              <Camera className="w-4 h-4 mr-2" />
                              {tt("guestForm.upload.useCamera", "Use Camera")}
                            </Button>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* Actions */}
              <div className="flex flex-col sm:flex-row gap-4 pt-8">
                {!resident && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={handleReset}
                    className="flex-1 h-12 text-base bg-transparent"
                    disabled={loading}
                  >
                    {tt("guestForm.buttons.reset", "Reset Form")}
                  </Button>
                )}
                <Button
                  type="submit"
                  className="flex-1 h-12 text-base bg-gradient-to-r from-blue-600 to-purple-600 hover:from-blue-700 hover:to-purple-700"
                  disabled={loading}
                >
                  {loading ? (
                    <div className="flex items-center gap-2">
                      <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                      {resident
                        ? tt("guestForm.buttons.updating", "Updating...")
                        : tt("guestForm.buttons.registering", "Registering...")}
                    </div>
                  ) : (
                    <>
                      {resident
                        ? tt("guestForm.buttons.update", "Update")
                        : tt("guestForm.buttons.register", "Register")}
                    </>
                  )}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      </div>

      {/* Camera dialogs */}
      <CameraCaptureDialog
        open={cameraOpenFor === "guest"}
        onOpenChange={(o) => setCameraOpenFor(o ? "guest" : null)}
        onCapture={(dataUrl) => handleCameraCaptured("guest", dataUrl)}
        preferredFacingMode="user"
      />
      <CameraCaptureDialog
        open={cameraOpenFor === "plate"}
        onOpenChange={(o) => setCameraOpenFor(o ? "plate" : null)}
        onCapture={(dataUrl) => handleCameraCaptured("plate", dataUrl)}
        preferredFacingMode="environment"
      />
    </div>
  );
}

export default GuestRegistrationForm;

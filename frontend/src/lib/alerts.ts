import 'sweetalert2/dist/sweetalert2.min.css'
import Swal from 'sweetalert2'

const confirmButtonColor = '#b45309'

export function showSuccessAlert(message: string): void {
  void Swal.fire({
    icon: 'success',
    text: message,
    toast: true,
    position: 'top-end',
    customClass: { popup: 'kue-kita-rounded-alert' },
    showConfirmButton: false,
    timer: 3500,
    timerProgressBar: true,
  })
}

export function showErrorAlert(message: string): void {
  void Swal.fire({
    icon: 'error',
    text: message,
    toast: true,
    position: 'top-end',
    customClass: { popup: 'kue-kita-rounded-alert' },
    showConfirmButton: false,
    timer: 5000,
    timerProgressBar: true,
  })
}

export async function confirmAction(title: string, message: string) {
  const result = await Swal.fire({
    icon: 'warning',
    title,
    text: message,
    showCancelButton: true,
    confirmButtonText: 'Ya, lanjutkan',
    cancelButtonText: 'Batal',
    confirmButtonColor,
    customClass: { popup: 'kue-kita-rounded-alert' },
  })

  return result.isConfirmed
}

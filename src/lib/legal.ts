/**
 * Textos legales de Congrega. Se muestran dentro de la app (Perfil y registro) y se publican como páginas web
 * con `node --experimental-strip-types scripts/build-legal.mts` (carpeta legal/), para las fichas de las tiendas.
 *
 * ANTES DE PUBLICAR: cambia SOPORTE_EMAIL por un correo real que leas, y RESPONSABLE por el nombre de la persona o
 * empresa que opera Congrega. Estos textos son una base razonable, no asesoría legal: haz que los revise un abogado.
 */
export const SOPORTE_EMAIL = 'evirtualidad@gmail.com';
export const RESPONSABLE = 'el equipo de Congrega';
export const LEGAL_FECHA = '3 de diciembre de 2026';

export type LegalKind = 'privacy' | 'terms';
export type LegalDoc = { title: string; sections: { h: string; p: string[] }[] };

export const LEGAL: Record<LegalKind, LegalDoc> = {
  privacy: {
    title: 'Política de privacidad',
    sections: [
      {
        h: 'Quiénes somos',
        p: [
          `Congrega es una aplicación para que las congregaciones compartan comunicados y peticiones de oración. La opera ${RESPONSABLE}. Para cualquier duda sobre tus datos escribe a ${SOPORTE_EMAIL}.`,
          `Última actualización: ${LEGAL_FECHA}.`,
        ],
      },
      {
        h: 'Qué datos recogemos',
        p: [
          'Tu nombre y tu número de teléfono, que usas para crear tu cuenta y entrar. Tu contraseña se guarda cifrada y nadie, incluidos nosotros, puede leerla.',
          'La congregación a la que perteneces, tu nivel (miembro, líder o administrador) y el estado de tu cuenta.',
          'Lo que publicas: comunicados, peticiones de oración e imágenes. También tu actividad dentro de la app: "Me gusta", comunicados leídos y peticiones por las que estás orando.',
          'Un identificador de tu dispositivo para enviarte notificaciones, solo si las aceptas.',
          'Tu confirmación de asistencia a los eventos, si la das.',
          'Si tu congregación usa el módulo de Finanzas: los registros contables que sus encargados anotan (ofrendas, gastos, aportes a proyectos con el nombre de quien aportó, montos y fechas) y, si los adjuntan, fotos de comprobantes.',
          'Para que la app abra sin internet, guarda en tu teléfono una copia de lo último que viste (comunicados, peticiones, eventos, grupos y miembros). Se borra al cerrar sesión.',
          'No recogemos tu ubicación, tus contactos ni datos para publicidad, y no usamos herramientas de seguimiento ni de análisis de terceros.',
        ],
      },
      {
        h: 'Para qué los usamos',
        p: [
          'Para crear y mantener tu cuenta, comprobar que perteneces a tu congregación, mostrarte su contenido, enviarte avisos importantes y moderar lo que se publica.',
          'No vendemos ni compartimos tus datos con fines comerciales.',
        ],
      },
      {
        h: 'Quién puede ver tu información',
        p: [
          'Los miembros de tu congregación ven tu nombre junto a lo que publicas. Los líderes y administradores de tu congregación también ven tu teléfono.',
          'Las peticiones marcadas como anónimas no muestran tu nombre a los demás miembros, pero los líderes y administradores pueden ver quién las envió para poder moderar.',
          'Finanzas: los administradores, los tesoreros y el encargado de cada proyecto ven los registros y las fotos de comprobantes. Los demás miembros solo ven los totales colectivos de las ofrendas (por reunión, nunca quién dio) y solo si el administrador lo permite, además de tus propios aportes a un proyecto y el avance de cada proyecto.',
          'Nadie fuera de tu congregación puede ver tu contenido ni tus datos.',
        ],
      },
      {
        h: 'Con quién los almacenamos',
        p: [
          'Usamos Supabase para la base de datos, el inicio de sesión y el almacenamiento de imágenes. Para las notificaciones usamos Firebase Cloud Messaging de Google en Android y el servicio de notificaciones de Expo en iPhone. Estos proveedores solo procesan los datos para prestar el servicio.',
        ],
      },
      {
        h: 'Cuánto tiempo los conservamos',
        p: [
          'Los comunicados y las peticiones se eliminan solos cuando termina la duración que se eligió al publicarlos. Las imágenes se borran con ellos.',
          'Tu cuenta se conserva hasta que la elimines.',
          'Los registros de Finanzas no se borran, se anulan con su motivo, para que la contabilidad de la congregación siempre cuadre. Si eliminas tu cuenta, tu nombre deja de aparecer en tus aportes, pero los montos se conservan.',
        ],
      },
      {
        h: 'Tus derechos',
        p: [
          'Puedes eliminar tu cuenta en cualquier momento desde Perfil, con el botón "Eliminar mi cuenta". Se borran tu nombre y tu teléfono, tu actividad y tus borradores, y se cierra tu acceso. Lo que ya habías publicado puede seguir visible, sin tu nombre, hasta que caduque.',
          `Para pedir una copia de tus datos, corregirlos o cualquier otra solicitud, escribe a ${SOPORTE_EMAIL}.`,
        ],
      },
      {
        h: 'Menores de edad',
        p: ['Congrega no está dirigida a menores de 13 años y no recogemos datos de ellos a sabiendas. Si crees que un menor se registró, avísanos y eliminaremos la cuenta.'],
      },
      {
        h: 'Cambios en esta política',
        p: ['Si la cambiamos de forma importante, te avisaremos en la app. La versión vigente siempre está disponible en Perfil.'],
      },
    ],
  },
  terms: {
    title: 'Términos de uso',
    sections: [
      {
        h: 'Aceptación',
        p: [`Al crear una cuenta en Congrega aceptas estos términos. Última actualización: ${LEGAL_FECHA}.`],
      },
      {
        h: 'Tu cuenta',
        p: [
          'Necesitas el código de tu congregación y la aprobación de un líder o administrador para entrar. Eres responsable de mantener segura tu contraseña y de que tus datos sean verdaderos.',
        ],
      },
      {
        h: 'Uso respetuoso',
        p: [
          'Congrega es un espacio de comunidad. No se permite publicar contenido ofensivo, que acose o discrimine, amenazas, spam, información falsa, contenido sexual, ni nada que sea ilegal o viole los derechos de otras personas.',
          'No compartas datos personales de otras personas sin su permiso.',
        ],
      },
      {
        h: 'Moderación',
        p: [
          'Los líderes y administradores revisan lo que se publica y pueden rechazar o eliminar contenido. Cualquier miembro puede reportar contenido inapropiado y bloquear a otros miembros desde el menú de cada publicación. Los líderes revisan los reportes y quitan el contenido que incumpla estas reglas.',
          'Podemos suspender o eliminar cuentas que incumplan estos términos.',
        ],
      },
      {
        h: 'Planes',
        p: [
          'Toda congregación nueva tiene una prueba de 14 días con todas las funciones. Después, para seguir usando Congrega se requiere una suscripción mensual que contrata la congregación con su administrador, fuera de la app. Los miembros nunca pagan dentro de Congrega.',
          'Los administradores reciben un aviso 3 días antes de que termine la prueba. Si la prueba o la suscripción vencen, la app se bloquea para toda la congregación hasta que se active o renueve la suscripción; el contenido se conserva y vuelve a estar disponible al hacerlo.',
        ],
      },
      {
        h: 'Finanzas',
        p: [
          'El módulo de Finanzas es una herramienta para que la congregación lleve el control de sus ofrendas, gastos y proyectos. Congrega no recibe, guarda ni transfiere dinero y no procesa pagos.',
          'Cada congregación es responsable de la veracidad de sus registros y de quién los maneja. Los registros no se borran: se anulan con un motivo, y un periodo cerrado ya no se puede modificar.',
        ],
      },
      {
        h: 'Contenido',
        p: [
          'Lo que publicas es tuyo y de la congregación. Nos autorizas a mostrarlo a los miembros de tu congregación mientras esté publicado. Eres responsable de lo que publicas.',
        ],
      },
      {
        h: 'Disponibilidad y responsabilidad',
        p: [
          'Hacemos lo posible por mantener el servicio disponible, pero se ofrece "tal cual", sin garantía de que funcione sin interrupciones. En la medida que permita la ley, no somos responsables de pérdidas derivadas del uso de la app.',
        ],
      },
      {
        h: 'Contacto',
        p: [`Para dudas, reportes o solicitudes escribe a ${SOPORTE_EMAIL}.`],
      },
    ],
  },
};

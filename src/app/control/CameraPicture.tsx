import type { ReactNode, SVGProps } from 'react';
import { useTranslation } from 'react-i18next';
import { fromStandard } from '../../board/electronic.ts';
import type { CameraView } from '../../protocol/control.ts';
import { project, type Homography } from '../../vision/homography.ts';
import type { Marker } from '../board/Board.tsx';
import { BoardOutline } from '../camera/BoardOutline.tsx';
import type { frameOf } from './look.ts';
import './control.scss';

/** What a camera sent, with the board's outline and this turn's darts, or `children` instead of them. */
export function CameraPicture({ view, frame, homography, markers, children, ...pointer }: {
  view: CameraView;
  frame: ReturnType<typeof frameOf>;
  homography: Homography | null;
  markers: Marker[];
  children?: ReactNode;
} & Pick<SVGProps<SVGSVGElement>, 'onPointerDown' | 'onPointerMove' | 'onPointerUp' | 'onPointerCancel'>) {
  const { t } = useTranslation();
  const viewBox = `${frame.x} ${frame.y} ${frame.width} ${frame.height}`;
  return (
    <div className="remote-picture" style={{ aspectRatio: `${frame.width} / ${frame.height}`, '--shape': frame.width / frame.height } as React.CSSProperties}>
      <svg viewBox={viewBox} role="img" aria-label={t('control.picture')}>
        <image href={`data:image/jpeg;base64,${view.image}`} width={view.width} height={view.height} />
      </svg>
      <BoardOutline
        homography={homography}
        width={view.width}
        height={view.height}
        viewBox={viewBox}
        style={{ '--view-scale': 1, touchAction: children ? 'none' : 'auto' } as React.CSSProperties}
        {...pointer}
      >
        {children ?? (homography && markers.map((m) => {
          const board = fromStandard(view.kind, m.xMm, m.yMm);
          const p = project(homography, board.x, board.y);
          // Darts keep their size on the screen.
          return <circle key={m.key} className="remote-dart" cx={p.x} cy={p.y} r={Math.max(frame.width, frame.height) / 100} />;
        }))}
      </BoardOutline>
    </div>
  );
}

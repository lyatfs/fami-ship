import { useReducedMotion } from '../../ui/useReducedMotion.js';
import { AppButton } from '../../ui/controls.jsx';
import { empty, tag } from '../../ui/primitives.jsx';
import { date } from '../../domain/core.js';
import { AnimatedGroup } from '../../ui/motion-primitives/animated-group';

const queueReveal = {
  container: { visible: {} },
  item: {
    hidden: { opacity: 0 },
    visible: { opacity: 1, transition: { duration: 0.26, ease: 'easeOut' } },
  },
};

function QueueTask({ task }) {
  return (
    <a className="dashboard-task" href={`#${task.page}/${encodeURIComponent(task.id)}`}>
      <span>
        <strong>{task.title}</strong>
        <small className="dashboard-task-meta">
          <span>{task.id}</span>
          {task.detail && <span>{task.detail}</span>}
          {task.time && <time dateTime={task.time}>{date(task.time)}</time>}
        </small>
      </span>
      {tag(task.status)}
    </a>
  );
}

function AdditionalTasks({ tasks }) {
  const reduceMotion = useReducedMotion();
  if (reduceMotion) {
    return (
      <ul className="dashboard-queue queue-more">
        {tasks.map((task) => (
          <li key={`${task.page}/${task.id}`}>
            <QueueTask task={task} />
          </li>
        ))}
      </ul>
    );
  }

  return (
    <AnimatedGroup
      as="ul"
      asChild="li"
      className="dashboard-queue queue-more"
      variants={queueReveal}
    >
      {tasks.map((task) => (
        <QueueTask key={`${task.page}/${task.id}`} task={task} />
      ))}
    </AnimatedGroup>
  );
}

export function WorkQueue({ queue, expanded }) {
  if (!queue.length) return empty('Không có công việc đang chờ', 'Trong phạm vi đang xem.');

  return (
    <>
      <ul className="dashboard-queue">
        {queue.slice(0, 6).map((task) => (
          <li key={`${task.page}/${task.id}`}>
            <QueueTask task={task} />
          </li>
        ))}
      </ul>
      <div id="dashboard-queue">
        {expanded && queue.length > 6 && <AdditionalTasks tasks={queue.slice(6)} />}
      </div>
      {queue.length > 6 && (
        <AppButton
          className="btn"
          data-dashboard-expand=""
          aria-expanded={expanded}
          aria-controls="dashboard-queue"
        >
          {expanded ? 'Thu gọn' : `Xem đủ ${queue.length} mục`}
        </AppButton>
      )}
    </>
  );
}

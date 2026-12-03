<?php

namespace App\Notifications;

use Illuminate\Bus\Queueable;
use Illuminate\Notifications\Notification;

class RequirementComplianceNotification extends Notification
{
    use Queueable;

    /**
     * @param  array<string, mixed>  $meta
     */
    public function __construct(
        public string $eventType,
        public string $title,
        public string $message,
        public ?int $requirementId = null,
        public ?string $actionUrl = null,
        public array $meta = []
    ) {}

    /**
     * @return array<int, string>
     */
    public function via(object $notifiable): array
    {
        return ['database'];
    }

    /**
     * @return array<string, mixed>
     */
    public function toArray(object $notifiable): array
    {
        return [
            'event_type' => $this->eventType,
            'title' => $this->title,
            'message' => $this->message,
            'requirement_id' => $this->requirementId,
            'action_url' => $this->actionUrl ?? '/faculty/requirements',
            'meta' => $this->meta,
        ];
    }
}
